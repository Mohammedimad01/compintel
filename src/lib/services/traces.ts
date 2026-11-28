import { z } from "zod";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { redactMessages, redactText, RedactionConfig, type ChatMessage } from "@/lib/redact";
import { stableStringify } from "@/lib/json";
import type { Task } from "@/lib/types";

/** Hash of the *input* (all non-assistant messages) for dedupe + eval leakage checks. */
export function inputHash(messages: ChatMessage[]): string {
  const input = messages.filter((m) => m.role !== "assistant").map((m) => ({ r: m.role, c: m.content.trim().replace(/\s+/g, " ") }));
  return sha256(stableStringify(input));
}

export type NewTrace = {
  id?: string; orgId: string; task: Pick<Task, "id" | "redaction">; source: "gateway" | "import" | "eval" | "demo";
  messages: ChatMessage[]; output: string | null; provider: string | null; model: string | null;
  modelVersionId?: string | null; promptTokens?: number | null; completionTokens?: number | null;
  latencyMs?: number | null; costUsd?: number | null; routing?: Record<string, unknown> | null;
  status?: "ok" | "error" | "validation_failed" | "fallback"; error?: string | null;
  isSynthetic?: boolean; isSimulated?: boolean; correctedOutput?: string | null; referenceOutput?: string | null;
  feedback?: "good" | "bad" | null;
};

export async function insertTrace(t: NewTrace): Promise<string> {
  const cfg = RedactionConfig.parse(t.task.redaction ?? {});
  const messages = redactMessages(t.messages, cfg);
  const output = t.output == null ? null : redactText(t.output, cfg);
  const corrected = t.correctedOutput == null ? null : redactText(t.correctedOutput, cfg);
  const reference = t.referenceOutput == null ? null : redactText(t.referenceOutput, cfg);
  const sql = db();
  const [row] = await sql<{ id: string }[]>`
    insert into traces (id, org_id, task_id, source, messages, output, provider, model, model_version_id,
      prompt_tokens, completion_tokens, latency_ms, cost_usd, routing, status, error, input_hash,
      is_synthetic, is_simulated, corrected_output, reference_output, feedback)
    values (${t.id ?? sql`gen_random_uuid()`}, ${t.orgId}, ${t.task.id}, ${t.source}, ${sql.json(messages as never)}, ${output}, ${t.provider}, ${t.model},
      ${t.modelVersionId ?? null}, ${t.promptTokens ?? null}, ${t.completionTokens ?? null}, ${t.latencyMs ?? null},
      ${t.costUsd ?? null}, ${t.routing ? sql.json(t.routing as never) : null}, ${t.status ?? "ok"}, ${t.error ?? null},
      ${inputHash(messages)}, ${t.isSynthetic ?? false}, ${t.isSimulated ?? false}, ${corrected}, ${reference}, ${t.feedback ?? null})
    returning id`;
  return row!.id;
}

// ── Bulk import (JSONL or CSV) ─────────────────────────────────
const ImportRow = z.object({
  messages: z.array(z.object({ role: z.enum(["system", "user", "assistant", "developer", "tool"]), content: z.string() })).optional(),
  input: z.string().optional(),
  system: z.string().optional(),
  output: z.string().nullable().optional(),
  /** Human-verified reference output (gold label); stored as reference_output. */
  expected: z.string().nullable().optional(),
  model: z.string().optional(),
  provider: z.string().optional(),
  prompt_tokens: z.number().optional(),
  completion_tokens: z.number().optional(),
  latency_ms: z.number().optional(),
  cost_usd: z.number().optional(),
}).refine((r) => r.messages || r.input, "row needs `messages` or `input`");

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; if (row.some((c) => c !== "")) rows.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some((c) => c !== "")) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ""])));
}

export function parseImport(text: string, format: "jsonl" | "csv") {
  const raw: unknown[] = format === "jsonl"
    ? text.split(/\r?\n/).filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`line ${i + 1}: invalid JSON`); } })
    : parseCsv(text).map((r) => ({
        ...r,
        ...(r.prompt_tokens ? { prompt_tokens: Number(r.prompt_tokens) } : {}),
        ...(r.completion_tokens ? { completion_tokens: Number(r.completion_tokens) } : {}),
        ...(r.latency_ms ? { latency_ms: Number(r.latency_ms) } : {}),
        ...(r.cost_usd ? { cost_usd: Number(r.cost_usd) } : {}),
        ...(r.messages ? { messages: JSON.parse(r.messages) } : {}),
      }));
  const ok: z.infer<typeof ImportRow>[] = [];
  const errors: string[] = [];
  raw.forEach((r, i) => {
    const p = ImportRow.safeParse(r);
    if (p.success) ok.push(p.data); else errors.push(`row ${i + 1}: ${p.error.issues[0]?.message}`);
  });
  return { rows: ok, errors };
}

/** Same as insertTrace for many rows: redaction + hashing in JS, one INSERT per 500 rows. */
export async function insertTracesBulk(ts: NewTrace[]) {
  const sql = db();
  for (let i = 0; i < ts.length; i += 500) {
    const rows = ts.slice(i, i + 500).map((t) => {
      const cfg = RedactionConfig.parse(t.task.redaction ?? {});
      const messages = redactMessages(t.messages, cfg);
      const r = (x: string | null | undefined) => (x == null ? null : redactText(x, cfg));
      return {
        org_id: t.orgId, task_id: t.task.id, source: t.source, messages, output: r(t.output), provider: t.provider, model: t.model,
        prompt_tokens: t.promptTokens ?? null, completion_tokens: t.completionTokens ?? null, latency_ms: t.latencyMs ?? null, cost_usd: t.costUsd ?? null,
        status: t.status ?? "ok", input_hash: inputHash(messages), is_synthetic: t.isSynthetic ?? false, is_simulated: t.isSimulated ?? false,
        corrected_output: r(t.correctedOutput), reference_output: r(t.referenceOutput),
      };
    });
    await sql`insert into traces (org_id, task_id, source, messages, output, provider, model, prompt_tokens, completion_tokens, latency_ms, cost_usd,
        status, input_hash, is_synthetic, is_simulated, corrected_output, reference_output)
      select (x->>'org_id')::uuid, (x->>'task_id')::uuid, x->>'source', x->'messages', x->>'output', x->>'provider', x->>'model',
        (x->>'prompt_tokens')::int, (x->>'completion_tokens')::int, (x->>'latency_ms')::int, (x->>'cost_usd')::numeric,
        x->>'status', x->>'input_hash', (x->>'is_synthetic')::boolean, (x->>'is_simulated')::boolean, x->>'corrected_output', x->>'reference_output'
      from jsonb_array_elements(${sql.json(rows as never)}) x`;
  }
  return ts.length;
}

export async function importTraces(orgId: string, task: Pick<Task, "id" | "redaction">, text: string, format: "jsonl" | "csv", opts: { synthetic?: boolean } = {}) {
  const { rows, errors } = parseImport(text, format);
  const batch: NewTrace[] = [];
  for (const r of rows) {
    const messages: ChatMessage[] = r.messages
      ? r.messages.filter((m) => m.role !== "assistant")
      : [...(r.system ? [{ role: "system" as const, content: r.system }] : []), { role: "user" as const, content: r.input! }];
    const output = r.output ?? r.messages?.find((m) => m.role === "assistant")?.content ?? null;
    batch.push({
      orgId, task, source: "import", messages, output,
      provider: r.provider ?? null, model: r.model ?? null,
      promptTokens: r.prompt_tokens, completionTokens: r.completion_tokens, latencyMs: r.latency_ms, costUsd: r.cost_usd,
      referenceOutput: r.expected ?? null, isSynthetic: opts.synthetic ?? false,
    });
  }
  const n = await insertTracesBulk(batch);
  return { imported: n, errors };
}
