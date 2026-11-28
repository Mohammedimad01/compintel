/**
 * The whole product loop on real Postgres with the offline (SIMULATED) providers:
 * capture → eval → train → promote → route → failures → retrain → gate → carry forward → savings → card.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { freshDb, makeUser } from "../helpers";
import { db } from "@/lib/db";
import { generateSynthetic, OUTPUT_SCHEMA, TASK_SLUG, goldToString } from "@/lib/synthetic/tickets";
import { MockInferenceProvider } from "@/lib/providers/mock";
import { handleChatCompletion, resolveTask } from "@/lib/services/gateway";
import { importTraces } from "@/lib/services/traces";
import { buildEvalSet, startEvalRun, compareRuns } from "@/lib/services/evals";
import { buildDataset } from "@/lib/services/datasets";
import { promote, retrain, rerunOnNewBase, startFineTune } from "@/lib/services/training";
import { drain } from "@/lib/services/jobs";
import { failureInbox, recordFeedback } from "@/lib/services/feedback";
import { taskSavings } from "@/lib/services/savings";
import { modelCard } from "@/lib/services/model-card";
import type { ModelVersion, Task } from "@/lib/types";

const GRADER = { type: "json" as const, schema: OUTPUT_SCHEMA as unknown as Record<string, unknown>, fields: [], passThreshold: 1, numericTolerance: 0.01 };

describe("own-your-intelligence loop (simulated providers)", () => {
  let orgId: string;
  let task: Task;
  const { history, production } = generateSynthetic(42, 600, 90);

  beforeAll(async () => {
    await freshDb();
    ({ orgId } = await makeUser("founder@example.com"));
    task = await resolveTask(orgId, TASK_SLUG, { provider: "mock", model: "frontier-sim" });
    await db()`update tasks set output_schema = ${db().json(OUTPUT_SCHEMA as never)}, name = 'Support triage' where id = ${task.id}`;
    task = (await db()<Task[]>`select * from tasks where id = ${task.id}`)[0]!;
  });

  it("captures through the gateway with redaction", async () => {
    const r = await handleChatCompletion({ orgId, apiKeyPrefix: "oyi_test_x", taskSlug: TASK_SLUG, body: { model: "mock/frontier-sim", messages: history[25]!.messages } });
    expect(r.kind).toBe("json");
    const [t] = await db()<{ messages: { content: string }[]; routing: { target: string } }[]>`select messages, routing from traces where org_id = ${orgId} order by created_at desc limit 1`;
    expect(JSON.stringify(t!.messages)).not.toMatch(/@example\.com/);
    expect(JSON.stringify(t!.messages)).toContain("[REDACTED_EMAIL]");
    expect(t!.routing.target).toBe("frontier");
  });

  it("imports history, builds an eval set, measures frontier and base", async () => {
    const mock = new MockInferenceProvider();
    const lines: string[] = [];
    for (const rec of history) {
      const out = await mock.chat({ model: "frontier-sim", messages: rec.messages });
      lines.push(JSON.stringify({ messages: rec.messages, output: out.content, expected: goldToString(rec.gold), model: "frontier-sim", provider: "mock", prompt_tokens: out.promptTokens, completion_tokens: out.completionTokens }));
    }
    const imp = await importTraces(orgId, task, lines.join("\n"), "jsonl", { synthetic: true });
    expect(imp.imported).toBe(history.length);

    const disputes = await db()<{ id: string }[]>`select id from traces where org_id = ${orgId} and source = 'import' and exists (select 1 from jsonb_array_elements(messages) m where m->>'role' = 'user' and (m->>'content' ilike '%dispute%' or m->>'content' ilike '%chargeback%'))`;
    expect(disputes.length).toBe(20);
    const es = await buildEvalSet(orgId, task.id, { name: "triage-eval-v1", size: 150, grader: GRADER, requireTraceIds: disputes.map((d) => d.id) });
    expect(es.n).toBe(150);

    await startEvalRun(orgId, es.evalSetId, { label: "frontier", provider: "mock", model: "frontier-sim" });
    await startEvalRun(orgId, es.evalSetId, { label: "base small", provider: "mock", model: "base-small-sim" });
    await drain(orgId);
    const runs = await db()<{ label: string; score: number; status: string; is_simulated: boolean; cost_per_1k: number }[]>`select label, score, status, is_simulated, cost_per_1k from eval_runs where org_id = ${orgId} order by label`;
    expect(runs.every((r) => r.status === "succeeded" && r.is_simulated)).toBe(true);
    const f = runs.find((r) => r.label === "frontier")!, b = runs.find((r) => r.label === "base small")!;
    expect(f.score).toBeGreaterThan(b.score);
    expect(f.cost_per_1k).toBeGreaterThan(0);
  });

  it("builds a dataset that never contains eval items", async () => {
    const ds = await buildDataset(orgId, task.id);
    expect(ds.report.excluded_eval_exact).toBeGreaterThanOrEqual(149);
    const leaks = await db()`select 1 from dataset_examples d join eval_items i on i.input_hash = d.input_hash where d.dataset_id = ${ds.datasetId}`;
    expect(leaks.length).toBe(0);
  });

  it("fine-tunes, evaluates, promotes and routes traffic to the owned model", async () => {
    const [ds] = await db()<{ id: string }[]>`select id from datasets where task_id = ${task.id} order by version desc limit 1`;
    const ft = await startFineTune(orgId, task.id, { datasetId: ds!.id, baseModel: "mock/knn-small" });
    await drain(orgId);
    const [mv] = await db()<ModelVersion[]>`select * from model_versions where id = ${ft.modelVersionId}`;
    expect(mv!.status).toBe("candidate");
    expect(Object.keys(mv!.eval_scores)).toHaveLength(1);
    await promote(orgId, mv!.id, "test");
    const [t] = await db()<Task[]>`select * from tasks where id = ${task.id}`;
    expect(t!.promoted_model_version_id).toBe(mv!.id);
    expect(t!.routing_mode).toBe("fallback");

    for (const rec of production) {
      await handleChatCompletion({ orgId, apiKeyPrefix: "oyi_test_x", taskSlug: TASK_SLUG, body: { model: "mock/frontier-sim", messages: rec.messages } });
    }
    const [cnt] = await db()<{ n: number }[]>`select count(*)::int n from traces where org_id = ${orgId} and model_version_id = ${mv!.id} and source = 'gateway'`;
    expect(cnt!.n).toBe(production.length);
  });

  it("turns production failures into a better model behind the eval gate", async () => {
    // Support agents correct the owned model's mistakes (gold labels from the synthetic generator).
    const traces = await db()<{ id: string; output: string; messages: { role: string; content: string }[] }[]>`
      select id, output, messages from traces where org_id = ${orgId} and source = 'gateway' and model_version_id is not null order by created_at`;
    let corrected = 0;
    for (const [i, t] of traces.entries()) {
      const gold = goldToString(production[i]!.gold);
      if (JSON.stringify(JSON.parse(t.output)) !== JSON.stringify(JSON.parse(gold))) {
        await recordFeedback(orgId, "test", { trace_id: t.id, rating: "bad", corrected_output: gold });
        corrected++;
      }
    }
    expect(corrected).toBeGreaterThan(0);
    expect((await failureInbox(orgId, task.id)).length).toBeGreaterThanOrEqual(corrected);

    const [before] = await db()<ModelVersion[]>`select m.* from model_versions m join tasks t on t.promoted_model_version_id = m.id where t.id = ${task.id}`;
    const rt = await retrain(orgId, task.id, "test");
    expect(rt.dataset.report.corrections).toBe(corrected);
    await drain(orgId);
    const [after] = await db()<ModelVersion[]>`select * from model_versions where id = ${rt.modelVersionId}`;
    expect(after!.gate).not.toBeNull();
    const setId = Object.keys(before!.eval_scores)[0]!;
    expect(after!.eval_scores[setId]!.score).toBeGreaterThan(before!.eval_scores[setId]!.score);
    expect(after!.gate!.decision).toBe("promoted");
    expect(after!.status).toBe("promoted");
  });

  it("carries the knowledge forward to a new base model", async () => {
    const nb = await rerunOnNewBase(orgId, task.id, "mock/knn-small-v2", "test");
    await drain(orgId);
    const [mv] = await db()<ModelVersion[]>`select * from model_versions where id = ${nb.modelVersionId}`;
    expect(mv!.purpose).toBe("new_base");
    expect(mv!.status).toBe("candidate");
    expect(Object.values(mv!.eval_scores)[0]!.score).toBeGreaterThan(0.5);
  });

  it("reports savings and quality from real runs, with labels", async () => {
    const s = await taskSavings(orgId, task.id);
    expect(s.requests).toBeGreaterThan(production.length);
    expect(s.routed_owned).toBe(production.length);
    expect(s.quality.owned).not.toBeNull();
    expect(s.labels.join(" ")).toMatch(/SIMULATED/);
    expect(s.frontier_monthly_usd).toBeGreaterThan(0);
  });

  it("renders a model card and a comparison view", async () => {
    const [t] = await db()<Task[]>`select * from tasks where id = ${task.id}`;
    const card = await modelCard(orgId, t!.promoted_model_version_id!);
    expect(card).toContain("SIMULATED");
    expect(card).toContain("Eval hold-out");
    const runs = await db()<{ id: string }[]>`select id from eval_runs where eval_set_id = ${t!.primary_eval_set_id}`;
    const cmp = await compareRuns(orgId, t!.primary_eval_set_id!, runs.map((r) => r.id));
    expect(cmp.length).toBe(150);
  });
});
