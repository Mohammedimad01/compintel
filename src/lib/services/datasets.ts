import { db } from "@/lib/db";
import { blobs } from "@/lib/storage";
import { validateOutput } from "./routing";
import { goldOf } from "./evals";
import type { ChatMessage } from "@/lib/redact";
import type { Task } from "@/lib/types";

export type DatasetFilters = {
  /** Only keep traces whose target output passes the task's output validation (schema). */
  requireValidOutput: boolean;
  /** Include human corrections (feedback) as targets. */
  includeCorrections: boolean;
  /** Exclude traces marked bad that have no correction. */
  excludeBadUncorrected: boolean;
  /** Near-duplicate threshold (Jaccard over word 5-grams) for leakage against eval items. */
  nearDupThreshold: number;
  /** Ignore traces produced by owned models (avoid training on our own outputs) unless corrected. */
  excludeOwnedOutputs: boolean;
};
export const DEFAULT_FILTERS: DatasetFilters = { requireValidOutput: true, includeCorrections: true, excludeBadUncorrected: true, nearDupThreshold: 0.9, excludeOwnedOutputs: true };

type TraceRow = {
  id: string; messages: ChatMessage[]; output: string | null; corrected_output: string | null; reference_output: string | null;
  feedback: string | null; input_hash: string; model_version_id: string | null; status: string;
};
type EvalRow = { input_hash: string; messages: ChatMessage[] };

const userText = (ms: ChatMessage[]) => ms.filter((m) => m.role === "user").map((m) => m.content).join("\n");
export function shingles(text: string, n = 5): Set<string> {
  const w = text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  const s = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) s.add(w.slice(i, i + n).join(" "));
  if (!s.size && w.length) s.add(w.join(" "));
  return s;
}
export function jaccard(a: Set<string>, b: Set<string>) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

/** Pure selection logic (unit-tested): holdout, filters, dedupe, leakage check. */
export function selectExamples(traces: TraceRow[], evalItems: EvalRow[], schema: Record<string, unknown> | null, f: DatasetFilters) {
  const evalHashes = new Set(evalItems.map((e) => e.input_hash));
  const evalSh = evalItems.map((e) => shingles(userText(e.messages)));
  const index = new Map<string, number[]>();
  evalSh.forEach((s, i) => s.forEach((g) => { const l = index.get(g) ?? []; l.push(i); index.set(g, l); }));

  const report = { candidates: traces.length, excluded_eval_exact: 0, excluded_eval_near_dup: 0, excluded_duplicate: 0, excluded_invalid: 0, excluded_bad_feedback: 0, excluded_no_target: 0, excluded_owned_output: 0, corrections: 0, near_dup_examples: [] as { trace_id: string; similarity: number }[] };
  const seen = new Set<string>();
  const out: { trace_id: string; messages: ChatMessage[]; input_hash: string; from_correction: boolean }[] = [];
  // corrections first so a corrected trace wins over an uncorrected duplicate
  const ordered = [...traces].sort((a, b) => Number(Boolean(b.corrected_output)) - Number(Boolean(a.corrected_output)));
  for (const t of ordered) {
    if (evalHashes.has(t.input_hash)) { report.excluded_eval_exact++; continue; }
    const corrected = f.includeCorrections && t.corrected_output != null;
    if (t.feedback === "bad" && !corrected && f.excludeBadUncorrected) { report.excluded_bad_feedback++; continue; }
    if (f.excludeOwnedOutputs && t.model_version_id && !corrected && !t.reference_output) { report.excluded_owned_output++; continue; }
    if (t.status === "error") { report.excluded_no_target++; continue; }
    const target = corrected ? t.corrected_output : (t.reference_output ?? t.output);
    if (!target) { report.excluded_no_target++; continue; }
    if (f.requireValidOutput && !validateOutput(target, schema).ok) { report.excluded_invalid++; continue; }
    if (seen.has(t.input_hash)) { report.excluded_duplicate++; continue; }
    const sh = shingles(userText(t.messages));
    const cands = new Set<number>();
    sh.forEach((g) => index.get(g)?.forEach((i) => cands.add(i)));
    let maxSim = 0;
    for (const i of cands) maxSim = Math.max(maxSim, jaccard(sh, evalSh[i]!));
    if (maxSim >= f.nearDupThreshold) {
      report.excluded_eval_near_dup++;
      if (report.near_dup_examples.length < 10) report.near_dup_examples.push({ trace_id: t.id, similarity: Number(maxSim.toFixed(3)) });
      continue;
    }
    seen.add(t.input_hash);
    if (corrected) report.corrections++;
    out.push({ trace_id: t.id, messages: [...t.messages.filter((m) => m.role !== "assistant"), { role: "assistant", content: target }], input_hash: t.input_hash, from_correction: corrected });
  }
  return { examples: out, report: { ...report, included: out.length, eval_items_held_out: evalItems.length } };
}

export async function buildDataset(orgId: string, taskId: string, filters: Partial<DatasetFilters> = {}) {
  const sql = db();
  const f = { ...DEFAULT_FILTERS, ...filters };
  const [task] = await sql<Task[]>`select * from tasks where id = ${taskId} and org_id = ${orgId}`;
  if (!task) throw new Error("task not found");
  const traces = await sql<TraceRow[]>`
    select id, messages, output, corrected_output, reference_output, feedback, input_hash, model_version_id, status
    from traces where org_id = ${orgId} and task_id = ${taskId} and source <> 'eval' order by created_at, id`;
  // Hold out EVERY eval set of the task, not just the primary one.
  const evalItems = await sql<EvalRow[]>`
    select i.input_hash, i.messages from eval_items i join eval_sets s on s.id = i.eval_set_id
    where s.task_id = ${taskId} and i.org_id = ${orgId}`;
  const { examples, report } = selectExamples(traces, evalItems, task.output_schema, f);
  if (examples.length < 10) throw new Error(`only ${examples.length} usable examples; need at least 10`);
  const jsonl = examples.map((e) => JSON.stringify({ messages: e.messages })).join("\n") + "\n";
  return sql.begin(async (tx) => {
    const [vrow] = await tx<{ v: number }[]>`select coalesce(max(version), 0) + 1 as v from datasets where task_id = ${taskId}`;
    const v = vrow!.v;
    const path = `${orgId}/${task.slug}/v${v}.jsonl`;
    await blobs().put("datasets", path, jsonl, "application/jsonl");
    const [ds] = await tx<{ id: string }[]>`
      insert into datasets (org_id, task_id, version, filters, n_examples, n_corrections, storage_path, leakage_report)
      values (${orgId}, ${taskId}, ${v}, ${tx.json(f as never)}, ${examples.length}, ${report.corrections}, ${path}, ${tx.json(report as never)})
      returning id`;
    await tx`insert into dataset_examples (org_id, dataset_id, trace_id, messages, input_hash, from_correction)
      select ${orgId}, ${ds!.id}, (x->>'trace_id')::uuid, x->'messages', x->>'input_hash', (x->>'from_correction')::boolean
      from jsonb_array_elements(${tx.json(examples as never)}) x`;
    return { datasetId: ds!.id, version: v, n: examples.length, report };
  });
}

export async function datasetJsonl(orgId: string, datasetId: string) {
  const rows = await db()<{ messages: ChatMessage[] }[]>`select messages from dataset_examples where dataset_id = ${datasetId} and org_id = ${orgId} order by id`;
  return rows.map((r) => JSON.stringify({ messages: r.messages })).join("\n") + "\n";
}
