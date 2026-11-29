import m0Recording from "../../../demo/recordings/m0.json";
/**
 * Demo orchestration: runs the investor-demo story against the real services.
 * Data is SYNTHETIC (src/lib/synthetic/tickets.ts). Providers are SIMULATED unless DEMO_LIVE=true.
 * Live mode uses real providers (and needs keys); it never fabricates outputs.
 */
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { generateSynthetic, goldToString, OUTPUT_SCHEMA, TASK_SLUG } from "@/lib/synthetic/tickets";
import { MockInferenceProvider } from "@/lib/providers/mock";
import { redactMessages, RedactionConfig } from "@/lib/redact";
import { handleChatCompletion, resolveTask } from "./gateway";
import { importTraces, inputHash } from "./traces";
import { tick } from "./jobs";
import { buildEvalSet, startEvalRun } from "./evals";
import { buildDataset } from "./datasets";
import { promote, rerunOnNewBase, retrain, startFineTune } from "./training";
import { recordFeedback } from "./feedback";
import { audit } from "./audit";
import type { ModelVersion, Task } from "@/lib/types";

export const DEMO_STEPS = [
  { id: "capture", title: "1 · Capture", blurb: "The frontier model handles support-ticket triage through our gateway. 50 live requests plus 1,450 historical logs become traces (emails/phones redacted)." },
  { id: "eval", title: "2 · Evaluate", blurb: "Build a 300-item eval set from traces (gold labels), then measure the frontier model and an untuned small open model." },
  { id: "train", title: "3 · Train", blurb: "Build dataset v1 (eval items held out, leakage-checked) and LoRA fine-tune a small open model." },
  { id: "promote", title: "4 · Promote & route", blurb: "Promote the owned model. Routing = owned with frontier fallback. 120 new production requests flow to it." },
  { id: "feedback", title: "5 · Failures → corrections", blurb: "Support agents mark wrong answers and submit corrections (a new 'dispute/chargeback' phrasing the model never saw)." },
  { id: "retrain", title: "6 · Retrain → gate → promote", blurb: "Dataset v2 with corrections → fine-tune → eval gate. Promoted only if it beats the current model." },
  { id: "newbase", title: "7 · Carry forward", blurb: "Re-run the same data + eval on a newer base model and compare against the current owned model." },
] as const;
export type DemoStep = (typeof DEMO_STEPS)[number]["id"];

const live = () => process.env.DEMO_LIVE === "true" && !env.demoOffline;
const cfg = () => live()
  ? { frontier: { provider: "openai", model: process.env.DEMO_FRONTIER_MODEL ?? "gpt-5-mini" }, base: { provider: "together", model: "Qwen/Qwen3.5-9B" }, ftBase: process.env.DEMO_BASE_MODEL ?? "Qwen/Qwen3.5-9B", newBase: "Qwen/Qwen3.5-9B" }
  : { frontier: { provider: "mock", model: "frontier-sim" }, base: { provider: "mock", model: "base-small-sim" }, ftBase: "mock/knn-small", newBase: "mock/knn-small-v2" };

export const GRADER = { type: "json" as const, schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>, fields: [] as string[], passThreshold: 1, numericTolerance: 0.01 };

async function demoTask(orgId: string): Promise<Task> {
  const c = cfg();
  let task = await resolveTask(orgId, TASK_SLUG, c.frontier);
  if (!task.output_schema) {
    await db()`update tasks set output_schema = ${db().json(OUTPUT_SCHEMA as never)}, name = 'Support ticket triage (synthetic)',
      frontier_provider = ${c.frontier.provider}, frontier_model = ${c.frontier.model} where id = ${task.id}`;
    task = (await db()<Task[]>`select * from tasks where id = ${task.id}`)[0]!;
  }
  return task;
}

export async function resetDemo(orgId: string) {
  const sql = db();
  await sql`delete from jobs where org_id = ${orgId}`;
  await sql`update tasks set promoted_model_version_id = null, primary_eval_set_id = null where org_id = ${orgId}`;
  await sql`delete from model_versions where org_id = ${orgId}`;
  await sql`delete from datasets where org_id = ${orgId}`;
  await sql`delete from eval_sets where org_id = ${orgId}`;
  await sql`delete from traces where org_id = ${orgId}`;
  await sql`delete from tasks where org_id = ${orgId}`;
  await audit(orgId, "system", "demo.reset");
}

function goldByHash(task: Task) {
  const { history, production } = generateSynthetic(42);
  const rc = RedactionConfig.parse(task.redaction ?? {});
  const m = new Map<string, string>();
  for (const r of [...history, ...production]) m.set(inputHash(redactMessages(r.messages, rc)), goldToString(r.gold));
  return m;
}

async function finishReadyJobs(orgId: string, budgetMs: number) {
  // Work through this org's runnable jobs ourselves. Jobs can also be locked by a concurrent tick (the
  // browser's job ticker), so "nothing to claim" is not "done": wait until no runnable job is left, or the
  // budget runs out. Jobs scheduled for later (real fine-tunes polling a provider) are left alone.
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    const r = await tick({ orgId, budgetMs: Math.max(1_000, deadline - Date.now()) });
    if (r.length) continue;
    const [row] = await db()<{ n: number }[]>`
      select count(*)::int n from jobs where org_id = ${orgId} and status in ('queued','running') and run_after <= now()`;
    if (!row || row.n === 0) return;
    await new Promise((res) => setTimeout(res, 500));
  }
}

export async function runDemoStep(orgId: string, step: DemoStep, actor: string): Promise<string> {
  const c = cfg();
  const task = await demoTask(orgId);
  const sql = db();
  const { history, production } = generateSynthetic(42);
  await audit(orgId, actor, `demo.${step}`);
  // Each step builds on the previous step's background jobs (eval runs, fine-tunes). Finish the ones that are
  // ready now, so a presenter clicking straight through never races the job runner. Real-provider jobs that
  // are waiting on a remote fine-tune stay queued and are reported by the step that needs them.
  if (step !== "capture") await finishReadyJobs(orgId, 45_000);

  switch (step) {
    case "capture": {
      for (const rec of history.slice(0, 50)) {
        await handleChatCompletion({ orgId, apiKeyPrefix: "demo", taskSlug: TASK_SLUG, body: { model: `${c.frontier.provider}/${c.frontier.model}`, messages: rec.messages, temperature: 0 } });
      }
      // Historical logs: gold labels from the customer's support team (synthetic here).
      const mock = new MockInferenceProvider();
      const lines: string[] = [];
      for (const rec of history.slice(50)) {
        const out = live() ? null : await mock.chat({ model: "frontier-sim", messages: rec.messages });
        lines.push(JSON.stringify({ messages: rec.messages, output: out?.content ?? null, expected: goldToString(rec.gold), provider: out ? "mock" : undefined, model: out ? "frontier-sim" : undefined, prompt_tokens: out?.promptTokens, completion_tokens: out?.completionTokens }));
      }
      const r = await importTraces(orgId, task, lines.join("\n"), "jsonl", { synthetic: true });
      // label the 50 live ones with gold too (as if reviewed)
      const gold = goldByHash(task);
      const liveRows = await sql<{ id: string; input_hash: string }[]>`select id, input_hash from traces where org_id = ${orgId} and source = 'gateway' and reference_output is null`;
      for (const t of liveRows) { const g = gold.get(t.input_hash); if (g) await sql`update traces set reference_output = ${g}, is_synthetic = true where id = ${t.id}`; }
      return `Captured 50 gateway requests and imported ${r.imported} historical traces.`;
    }
    case "eval": {
      const disputes = await sql<{ id: string }[]>`select id from traces where org_id = ${orgId} and task_id = ${task.id} and exists (select 1 from jsonb_array_elements(messages) m where m->>'role' = 'user' and (m->>'content' ilike '%dispute%' or m->>'content' ilike '%chargeback%'))`;
      const es = await buildEvalSet(orgId, task.id, { name: "triage-eval-300", size: 300, grader: GRADER, requireTraceIds: disputes.map((d) => d.id), onlyWithReference: true });
      await startEvalRun(orgId, es.evalSetId, { label: `frontier · ${c.frontier.model}`, ...c.frontier });
      await startEvalRun(orgId, es.evalSetId, { label: `untuned base · ${c.base.model}`, ...c.base });
      return `Eval set with ${es.n} items (${disputes.length} from the dispute slice). Frontier + base eval runs queued.`;
    }
    case "train": {
      const ds = await buildDataset(orgId, task.id);
      const ft = await startFineTune(orgId, task.id, { datasetId: ds.datasetId, baseModel: c.ftBase, actor });
      return `Dataset v${ds.version}: ${ds.n} examples, ${ds.report.excluded_eval_exact} eval items held out, ${ds.report.excluded_eval_near_dup} near-duplicates removed. Fine-tune ${ft.name} started.`;
    }
    case "promote": {
      const [mv] = await sql<ModelVersion[]>`select * from model_versions where task_id = ${task.id} and status in ('candidate','promoted') and purpose = 'train' order by created_at desc limit 1`;
      if (!mv) throw new Error("no candidate model yet: run step 3 and wait for training + eval");
      await promote(orgId, mv.id, actor);
      for (const rec of production) {
        await handleChatCompletion({ orgId, apiKeyPrefix: "demo", taskSlug: TASK_SLUG, body: { model: `${c.frontier.provider}/${c.frontier.model}`, messages: rec.messages, temperature: 0 } });
      }
      return `Promoted ${mv.name}; ${production.length} production requests routed (owned, fallback to frontier on invalid output).`;
    }
    case "feedback": {
      const gold = goldByHash(task);
      const rows = await sql<{ id: string; output: string | null; input_hash: string }[]>`
        select id, output, input_hash from traces where org_id = ${orgId} and task_id = ${task.id} and source = 'gateway' and model_version_id is not null and feedback is null`;
      let bad = 0, good = 0;
      for (const t of rows) {
        const g = gold.get(t.input_hash);
        if (!g) continue;
        let same = false;
        try { same = JSON.stringify(JSON.parse(t.output ?? "")) === JSON.stringify(JSON.parse(g)); } catch { same = false; }
        if (same) { await recordFeedback(orgId, "demo:support-agent", { trace_id: t.id, rating: "good" }); good++; }
        else { await recordFeedback(orgId, "demo:support-agent", { trace_id: t.id, rating: "bad", corrected_output: g, note: "corrected by support agent (synthetic)" }); bad++; }
      }
      return `Support agents reviewed ${good + bad} owned-model answers: ${bad} corrected, ${good} confirmed.`;
    }
    case "retrain": {
      const r = await retrain(orgId, task.id, actor);
      return `Dataset v${r.dataset.version} (${r.dataset.n} examples, ${r.dataset.report.corrections} corrections). Retraining ${r.name}; the eval gate decides promotion.`;
    }
    case "newbase": {
      const r = await rerunOnNewBase(orgId, task.id, c.newBase, actor);
      return `Fine-tuning ${r.name} on new base ${c.newBase} with the latest dataset; it will be evaluated on the same eval set.`;
    }
  }
}

/** Recorded real results from `npm run m0` (demo/recordings/m0.json), shown in offline mode. */
/** Recorded real M0 run. Imported statically so it is bundled into the serverless function on Vercel. */
export function loadRecordings(): M0Recording | null {
  return m0Recording.runs?.length ? (m0Recording as M0Recording) : null;
}
export type M0Recording = { recorded_at: string; runs: { label: string; provider: string; model: string; score: number; mean_field_score?: number; n: number; cost_per_1k: number | null; p50_ms: number | null; p95_ms: number | null; where?: string }[] };
