import { z } from "zod";
import { extractJson, stableStringify } from "@/lib/json";
import { validateSchema } from "@/lib/schema";
import type { InferenceProvider } from "@/lib/providers/types";

export const GraderConfig = z.discriminatedUnion("type", [
  z.object({ type: z.literal("exact"), trim: z.boolean().default(true), caseInsensitive: z.boolean().default(false) }),
  z.object({
    type: z.literal("json"),
    schema: z.record(z.string(), z.unknown()).optional(),
    /** Fields compared against gold. Empty → all keys of gold. */
    fields: z.array(z.string()).default([]),
    /** An item passes when the field-match score is ≥ this (1 = every field must match). */
    passThreshold: z.number().min(0).max(1).default(1),
    numericTolerance: z.number().min(0).default(0.01),
  }),
  z.object({ type: z.literal("regex"), pattern: z.string().min(1), flags: z.string().default("") }),
  z.object({ type: z.literal("numeric"), tolerance: z.number().min(0).default(0), relative: z.boolean().default(false), field: z.string().optional() }),
  z.object({
    type: z.literal("llm_judge"),
    rubric: z.string().min(1),
    judgeProvider: z.string().default("openai"),
    judgeModel: z.string().default("gpt-5-mini"),
    passThreshold: z.number().min(0).max(1).default(0.7),
  }),
]);
export type GraderConfig = z.infer<typeof GraderConfig>;

export type GradeResult = { score: number; passed: boolean; details: Record<string, unknown> };

const numEq = (a: unknown, b: unknown, tol: number) =>
  typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= tol : stableStringify(a) === stableStringify(b);

export function gradeExact(output: string, gold: string, c: Extract<GraderConfig, { type: "exact" }>): GradeResult {
  let o = output, g = gold;
  if (c.trim) { o = o.trim(); g = g.trim(); }
  if (c.caseInsensitive) { o = o.toLowerCase(); g = g.toLowerCase(); }
  const ok = o === g;
  return { score: ok ? 1 : 0, passed: ok, details: {} };
}

export function gradeJson(output: string, gold: string, c: Extract<GraderConfig, { type: "json" }>): GradeResult {
  const parsed = extractJson(output);
  if (!parsed.ok) return { score: 0, passed: false, details: { error: parsed.error, valid_json: false } };
  let schemaErrors: string[] = [];
  if (c.schema) schemaErrors = validateSchema(c.schema, parsed.value).errors;
  const g = extractJson(gold);
  if (!g.ok || typeof g.value !== "object" || g.value === null) return { score: 0, passed: false, details: { error: "gold is not JSON" } };
  const goldObj = g.value as Record<string, unknown>;
  const out = (typeof parsed.value === "object" && parsed.value !== null ? parsed.value : {}) as Record<string, unknown>;
  const fields = c.fields.length ? c.fields : Object.keys(goldObj);
  const field_results: Record<string, { expected: unknown; got: unknown; match: boolean }> = {};
  let matched = 0;
  for (const f of fields) {
    const match = numEq(out[f], goldObj[f], c.numericTolerance);
    if (match) matched++;
    field_results[f] = { expected: goldObj[f] ?? null, got: out[f] ?? null, match };
  }
  const schemaOk = schemaErrors.length === 0;
  const score = schemaOk ? (fields.length ? matched / fields.length : 1) : 0;
  return { score, passed: schemaOk && score >= c.passThreshold, details: { valid_json: true, schema_ok: schemaOk, schema_errors: schemaErrors.slice(0, 5), fields: field_results } };
}

export function gradeRegex(output: string, _gold: string, c: Extract<GraderConfig, { type: "regex" }>): GradeResult {
  const ok = new RegExp(c.pattern, c.flags).test(output);
  return { score: ok ? 1 : 0, passed: ok, details: { pattern: c.pattern } };
}

function numberFrom(text: string, field?: string): number | null {
  if (field) {
    const p = extractJson(text);
    if (p.ok && typeof p.value === "object" && p.value) {
      const v = (p.value as Record<string, unknown>)[field];
      return typeof v === "number" ? v : v == null ? null : Number(v);
    }
  }
  const m = text.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

export function gradeNumeric(output: string, gold: string, c: Extract<GraderConfig, { type: "numeric" }>): GradeResult {
  const o = numberFrom(output, c.field), g = numberFrom(gold, c.field);
  if (o === null || g === null || Number.isNaN(o)) return { score: o === g ? 1 : 0, passed: o === g, details: { got: o, expected: g } };
  const diff = Math.abs(o - g);
  const ok = c.relative ? diff <= Math.abs(g) * c.tolerance : diff <= c.tolerance;
  return { score: ok ? 1 : 0, passed: ok, details: { got: o, expected: g, diff } };
}

export function judgePrompt(rubric: string, input: string, output: string, gold: string) {
  return `You are grading a model's answer for a business task.
Rubric:
${rubric}

Task input:
<input>
${input}
</input>

Reference answer:
<reference>
${gold}
</reference>

Candidate answer:
<candidate>
${output}
</candidate>

Respond with ONLY a JSON object: {"score": <number between 0 and 1>, "reason": "<one sentence>"}`;
}

export async function gradeLlmJudge(
  output: string, gold: string, input: string,
  c: Extract<GraderConfig, { type: "llm_judge" }>,
  judge: InferenceProvider,
): Promise<GradeResult & { judgePrompt: string; judgeCostTokens: { prompt: number; completion: number } }> {
  const prompt = judgePrompt(c.rubric, input, output, gold);
  const r = await judge.chat({ model: c.judgeModel, messages: [{ role: "user", content: prompt }], temperature: 0 });
  const p = extractJson(r.content);
  const v = p.ok ? (p.value as { score?: unknown; reason?: unknown }) : {};
  const score = typeof v.score === "number" ? Math.max(0, Math.min(1, v.score)) : 0;
  return {
    score, passed: score >= c.passThreshold,
    details: { reason: typeof v.reason === "string" ? v.reason : "judge returned unparseable output", judge_model: `${judge.name}/${c.judgeModel}`, judge_simulated: judge.simulated },
    judgePrompt: prompt,
    judgeCostTokens: { prompt: r.promptTokens, completion: r.completionTokens },
  };
}

/** Synchronous graders (everything except the LLM judge). */
export function gradeSync(output: string, gold: string, c: GraderConfig): GradeResult {
  switch (c.type) {
    case "exact": return gradeExact(output, gold, c);
    case "json": return gradeJson(output, gold, c);
    case "regex": return gradeRegex(output, gold, c);
    case "numeric": return gradeNumeric(output, gold, c);
    case "llm_judge": throw new Error("llm_judge is async, use gradeLlmJudge");
  }
}
