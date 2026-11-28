import { db } from "@/lib/db";
import { GraderConfig, gradeLlmJudge, gradeSync, judgePrompt, type GradeResult } from "@/lib/graders";
import { getInferenceProvider } from "@/lib/providers/registry";
import { priceFor, tokenCost } from "@/lib/pricing";
import type { ChatMessage } from "@/lib/redact";
import type { Job, ModelVersion } from "@/lib/types";

export const goldOf = (t: { corrected_output: string | null; reference_output: string | null; output: string | null }) =>
  t.corrected_output ?? t.reference_output ?? t.output;

/** Deterministic shuffle so eval sampling is reproducible. */
export function seededShuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0) / 4294967296);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/**
 * Workflow → eval: sample traces of a task, dedupe by input, take gold = correction ?? reference ?? output.
 * `requireTraceIds` forces specific traces in (e.g. a regression slice of known failures).
 */
export async function buildEvalSet(orgId: string, taskId: string, opts: {
  name: string; size: number; grader: GraderConfig; seed?: number; requireTraceIds?: string[]; onlyWithReference?: boolean;
}) {
  const sql = db();
  const grader = GraderConfig.parse(opts.grader);
  const traces = await sql<{ id: string; messages: ChatMessage[]; output: string | null; corrected_output: string | null; reference_output: string | null; input_hash: string; feedback: string | null }[]>`
    select id, messages, output, corrected_output, reference_output, input_hash, feedback from traces
    where org_id = ${orgId} and task_id = ${taskId} and source <> 'eval'
    order by created_at, id`;
  const required = new Set(opts.requireTraceIds ?? []);
  const eligible = traces.filter((t) => goldOf(t) && !(t.feedback === "bad" && !t.corrected_output) && (!opts.onlyWithReference || t.reference_output || t.corrected_output));
  const ordered = [...eligible.filter((t) => required.has(t.id)), ...seededShuffle(eligible.filter((t) => !required.has(t.id)), opts.seed ?? 7)];
  const seen = new Set<string>();
  const picked: (typeof traces)[number][] = [];
  for (const t of ordered) {
    if (picked.length >= opts.size) break;
    if (seen.has(t.input_hash)) continue;
    seen.add(t.input_hash);
    picked.push(t);
  }
  return sql.begin(async (tx) => {
    const [set] = await tx<{ id: string }[]>`
      insert into eval_sets (org_id, task_id, name, grader) values (${orgId}, ${taskId}, ${opts.name}, ${tx.json(grader as never)}) returning id`;
    const rows = picked.map((t) => ({ trace_id: t.id, messages: t.messages, gold: goldOf(t)!, corrected: Boolean(t.corrected_output), input_hash: t.input_hash }));
    await tx`insert into eval_items (org_id, eval_set_id, trace_id, messages, gold_output, corrected, input_hash)
      select ${orgId}, ${set!.id}, (x->>'trace_id')::uuid, x->'messages', x->>'gold', (x->>'corrected')::boolean, x->>'input_hash'
      from jsonb_array_elements(${tx.json(rows as never)}) x`;
    await tx`update tasks set primary_eval_set_id = coalesce(primary_eval_set_id, ${set!.id}) where id = ${taskId} and org_id = ${orgId}`;
    return { evalSetId: set!.id, n: picked.length, deduped: eligible.length - new Set(eligible.map((t) => t.input_hash)).size };
  });
}

export async function correctEvalItem(orgId: string, itemId: string, gold: string) {
  await db()`update eval_items set gold_output = ${gold}, corrected = true where id = ${itemId} and org_id = ${orgId}`;
}

export type EvalTarget = { label: string; provider: string; model: string; modelVersionId?: string | null };

export async function startEvalRun(orgId: string, evalSetId: string, target: EvalTarget, extra: Record<string, unknown> = {}) {
  const sql = db();
  const [cnt] = await sql<{ n: number }[]>`select count(*)::int as n from eval_items where eval_set_id = ${evalSetId} and org_id = ${orgId}`;
  const simulated = target.provider === "mock";
  const [run] = await sql<{ id: string }[]>`
    insert into eval_runs (org_id, eval_set_id, label, provider, model, model_version_id, n_total, is_simulated, status)
    values (${orgId}, ${evalSetId}, ${target.label}, ${target.provider}, ${target.model}, ${target.modelVersionId ?? null}, ${cnt!.n}, ${simulated}, 'queued')
    returning id`;
  await sql`insert into jobs (org_id, kind, payload) values (${orgId}, 'eval_run', ${sql.json({ eval_run_id: run!.id, ...extra } as never)})`;
  return run!.id;
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
};

/** Advance an eval run by one chunk. Returns true when the run is complete. */
export async function advanceEvalRun(job: Job, chunk = 60, concurrency = 8): Promise<boolean> {
  const sql = db();
  const runId = job.payload.eval_run_id as string;
  const [run] = await sql<{ id: string; org_id: string; eval_set_id: string; provider: string; model: string; model_version_id: string | null; status: string }[]>`
    select id, org_id, eval_set_id, provider, model, model_version_id, status from eval_runs where id = ${runId} and org_id = ${job.org_id}`;
  if (!run) throw new Error("eval run not found");
  const [set] = await sql<{ grader: unknown }[]>`select grader from eval_sets where id = ${run.eval_set_id}`;
  const grader = GraderConfig.parse(set!.grader);
  await sql`update eval_runs set status = 'running' where id = ${runId} and status = 'queued'`;

  let mv: ModelVersion | undefined;
  if (run.model_version_id) [mv] = await sql<ModelVersion[]>`select * from model_versions where id = ${run.model_version_id}`;
  const provider = await getInferenceProvider(run.org_id, run.provider);
  const judge = grader.type === "llm_judge" ? await getInferenceProvider(run.org_id, grader.judgeProvider) : null;
  const price = mv?.cost_model ?? priceFor(run.provider, run.model);

  const items = await sql<{ id: string; messages: ChatMessage[]; gold_output: string }[]>`
    select i.id, i.messages, i.gold_output from eval_items i
    where i.eval_set_id = ${run.eval_set_id} and i.org_id = ${run.org_id}
      and not exists (select 1 from eval_results r where r.eval_run_id = ${runId} and r.eval_item_id = i.id)
    order by i.id limit ${chunk}`;

  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const item = items[cursor++]!;
      let output = "", latency: number | null = null, pt = 0, ct = 0, cost: number | null = null;
      let g: GradeResult & { judgePrompt?: string };
      try {
        const r = await provider.chat({ model: run.model, messages: item.messages.filter((m) => m.role !== "assistant"), temperature: 0 });
        output = r.content; latency = r.latencyMs; pt = r.promptTokens; ct = r.completionTokens;
        cost = price?.kind === "per_token" ? tokenCost(price, pt, ct) : null;
        if (grader.type === "llm_judge") {
          const input = item.messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");
          g = await gradeLlmJudge(output, item.gold_output, input, grader, judge!);
          g.details.judge_prompt = g.judgePrompt;
        } else g = gradeSync(output, item.gold_output, grader);
      } catch (e) {
        g = { score: 0, passed: false, details: { error: (e as Error).message.slice(0, 300) } };
      }
      await sql`insert into eval_results (org_id, eval_run_id, eval_item_id, output, passed, score, details, latency_ms, cost_usd, prompt_tokens, completion_tokens)
        values (${run.org_id}, ${runId}, ${item.id}, ${output}, ${g.passed}, ${g.score}, ${sql.json(g.details as never)}, ${latency}, ${cost}, ${pt}, ${ct})
        on conflict (eval_run_id, eval_item_id) do nothing`;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));

  const [agg] = await sql<{ n: number; passed: number; score: number | null; cost: number | null; any_null_cost: boolean; lat: number[] | null; errors: number }[]>`
    select count(*)::int n, count(*) filter (where passed)::int passed, avg(score)::float8 score,
      sum(cost_usd)::float8 cost, bool_or(cost_usd is null) any_null_cost,
      array_agg(latency_ms) filter (where latency_ms is not null) lat,
      count(*) filter (where details ? 'error' and output = '')::int errors
    from eval_results where eval_run_id = ${runId}`;
  const done = agg!.n >= (await sql<{ n: number }[]>`select n_total n from eval_runs where id = ${runId}`)[0]!.n;
  const lat = agg!.lat ?? [];
  await sql`update eval_runs set n_done = ${agg!.n}, n_passed = ${agg!.passed}, score = ${agg!.score},
      cost_usd = ${agg!.cost ?? 0}, cost_per_1k = ${agg!.any_null_cost ? null : agg!.n ? ((agg!.cost ?? 0) / agg!.n) * 1000 : null},
      p50_ms = ${pct(lat, 50)}, p95_ms = ${pct(lat, 95)},
      judge_prompt = ${grader.type === "llm_judge" ? judgePrompt(grader.rubric, "{input}", "{candidate}", "{reference}") : null},
      status = ${done ? (agg!.errors === agg!.n && agg!.n > 0 ? "failed" : "succeeded") : "running"},
      error = ${done && agg!.errors === agg!.n && agg!.n > 0 ? "every item errored (see results)" : null},
      finished_at = ${done ? sql`now()` : null}
    where id = ${runId}`;
  if (done && run.model_version_id) {
    await sql`update model_versions set eval_scores = eval_scores || ${sql.json({ [run.eval_set_id]: { score: agg!.score ?? 0, run_id: runId } } as never)}
      where id = ${run.model_version_id}`;
  }
  return done;
}

/** Side-by-side: every item with each run's output + pass/fail, failures first. */
export async function compareRuns(orgId: string, evalSetId: string, runIds: string[]) {
  const sql = db();
  const rows = await sql<{ item_id: string; messages: ChatMessage[]; gold_output: string; run_id: string; output: string | null; passed: boolean | null; score: number | null; details: Record<string, unknown> | null }[]>`
    select i.id item_id, i.messages, i.gold_output, r.eval_run_id run_id, r.output, r.passed, r.score, r.details
    from eval_items i left join eval_results r on r.eval_item_id = i.id and r.eval_run_id = any(${runIds}::uuid[])
    where i.eval_set_id = ${evalSetId} and i.org_id = ${orgId}`;
  const byItem = new Map<string, { item_id: string; input: string; gold: string; runs: Record<string, { output: string | null; passed: boolean | null; score: number | null; details: Record<string, unknown> | null }> }>();
  for (const r of rows) {
    const e = byItem.get(r.item_id) ?? { item_id: r.item_id, input: r.messages.filter((m) => m.role === "user").map((m) => m.content).join("\n"), gold: r.gold_output, runs: {} };
    if (r.run_id) e.runs[r.run_id] = { output: r.output, passed: r.passed, score: r.score, details: r.details };
    byItem.set(r.item_id, e);
  }
  const list = [...byItem.values()];
  const fails = (e: (typeof list)[number]) => Object.values(e.runs).filter((x) => x.passed === false).length;
  return list.sort((a, b) => fails(b) - fails(a));
}
