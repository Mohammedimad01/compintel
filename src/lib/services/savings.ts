import { db } from "@/lib/db";
import { HOURS_PER_MONTH, priceFor, tokenCost, type CostModel } from "@/lib/pricing";
import type { ModelVersion, Task } from "@/lib/types";

export type TaskSavings = {
  task: Pick<Task, "id" | "slug" | "name" | "routing_mode" | "frontier_provider" | "frontier_model">;
  window_days: 30;
  requests: number; routed_owned: number; routed_frontier: number; fallbacks: number;
  simulated_share: number;
  frontier_price_verified: boolean | null;
  /** What all requests would cost on the frontier model (actual frontier traces + counterfactual for owned-routed ones, same token counts). */
  frontier_monthly_usd: number | null;
  /** Actual: frontier-routed spend + owned model hosting. */
  current_monthly_usd: number | null;
  owned_cost_model: CostModel | null;
  owned_hosting_monthly_usd: number | null;
  /** Requests/month where dedicated hosting breaks even vs frontier (per_hour cost models only). */
  break_even_requests_per_month: number | null;
  quality: { owned: number | null; frontier: number | null; delta: number | null; eval_set_id: string | null };
  /** PROJECTION: per-request averages from the window × a fixed volume. Labelled in the UI. */
  projection: { volume: number; frontier_usd: number | null; owned_usd: number | null } | null;
  labels: string[];
};
export const PROJECTION_VOLUME = 1_000_000;

export async function taskSavings(orgId: string, taskId: string): Promise<TaskSavings> {
  const sql = db();
  const [task] = await sql<Task[]>`select * from tasks where id = ${taskId} and org_id = ${orgId}`;
  if (!task) throw new Error("task not found");
  const rows = await sql<{ model_version_id: string | null; provider: string | null; model: string | null; prompt_tokens: number | null; completion_tokens: number | null; cost_usd: number | null; status: string; is_simulated: boolean }[]>`
    select model_version_id, provider, model, prompt_tokens, completion_tokens, cost_usd, status, is_simulated
    from traces where org_id = ${orgId} and task_id = ${taskId} and source = 'gateway'
      and created_at > now() - interval '30 days' and coalesce(routing->>'role','') <> 'fallback_source'`;
  const frontierPrice = priceFor(task.frontier_provider, task.frontier_model);
  const labels: string[] = [];
  let frontierAll = 0, frontierActual = 0, ownedPerToken = 0, owned = 0, fallbacks = 0, sim = 0, missing = false;
  for (const r of rows) {
    const pt = r.prompt_tokens ?? 0, ct = r.completion_tokens ?? 0;
    const cf = tokenCost(frontierPrice, pt, ct);
    if (cf == null) missing = true; else frontierAll += cf;
    if (r.is_simulated) sim++;
    if (r.status === "fallback") fallbacks++;
    if (r.model_version_id) { owned++; ownedPerToken += r.cost_usd ?? 0; }
    else frontierActual += r.cost_usd ?? cf ?? 0;
  }
  let mv: ModelVersion | undefined;
  if (task.promoted_model_version_id) [mv] = await sql<ModelVersion[]>`select * from model_versions where id = ${task.promoted_model_version_id}`;
  const cm = mv?.cost_model ?? null;
  const hosting = cm?.kind === "per_hour" ? cm.usdPerHour * cm.replicas * HOURS_PER_MONTH : cm?.kind === "per_token" ? ownedPerToken : null;
  const perReqFrontier = rows.length && !missing ? frontierAll / rows.length : null;
  const breakEven = cm?.kind === "per_hour" && perReqFrontier ? Math.ceil((cm.usdPerHour * cm.replicas * HOURS_PER_MONTH) / perReqFrontier) : null;
  if (missing) labels.push(`No price on file for ${task.frontier_provider}/${task.frontier_model}: frontier cost unknown`);
  if (frontierPrice && !frontierPrice.verified) labels.push("Frontier price unverified (see DECISIONS D9)");
  if (owned) labels.push("Frontier cost of owned-routed requests is a counterfactual using the same token counts (ESTIMATED)");
  if (cm?.kind === "per_hour") labels.push(`Owned hosting is fixed capacity: ${cm.replicas}× ${cm.hardware} at $${cm.usdPerHour}/h × ${HOURS_PER_MONTH} h`);
  if (cm?.kind === "per_token" && cm.source.startsWith("ASSUMPTION")) labels.push(cm.source);
  if (sim) labels.push(`${sim} of ${rows.length} requests were served by SIMULATED providers`);

  const [q] = await sql<{ owned: number | null; frontier: number | null }[]>`
    select
      (select score from eval_runs where eval_set_id = ${task.primary_eval_set_id} and model_version_id = ${task.promoted_model_version_id} and status = 'succeeded' order by created_at desc limit 1)::float8 owned,
      (select score from eval_runs where eval_set_id = ${task.primary_eval_set_id} and provider = ${task.frontier_provider} and model = ${task.frontier_model} and model_version_id is null and status = 'succeeded' order by created_at desc limit 1)::float8 frontier`;
  const ownedPerReq = owned && cm?.kind === "per_token" ? ownedPerToken / owned : null;
  const projection = perReqFrontier == null ? null : {
    volume: PROJECTION_VOLUME,
    frontier_usd: perReqFrontier * PROJECTION_VOLUME,
    owned_usd: cm?.kind === "per_hour" ? cm.usdPerHour * cm.replicas * HOURS_PER_MONTH : ownedPerReq != null ? ownedPerReq * PROJECTION_VOLUME : null,
  };
  return {
    projection,
    task: { id: task.id, slug: task.slug, name: task.name, routing_mode: task.routing_mode, frontier_provider: task.frontier_provider, frontier_model: task.frontier_model },
    window_days: 30, requests: rows.length, routed_owned: owned, routed_frontier: rows.length - owned, fallbacks,
    simulated_share: rows.length ? sim / rows.length : 0,
    frontier_price_verified: frontierPrice?.verified ?? null,
    frontier_monthly_usd: missing ? null : frontierAll,
    current_monthly_usd: hosting == null ? (missing ? null : frontierActual) : frontierActual + hosting,
    owned_cost_model: cm, owned_hosting_monthly_usd: hosting,
    break_even_requests_per_month: breakEven,
    quality: { owned: q?.owned ?? null, frontier: q?.frontier ?? null, delta: q?.owned != null && q?.frontier != null ? q.owned - q.frontier : null, eval_set_id: task.primary_eval_set_id },
    labels,
  };
}
