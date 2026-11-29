"use server";
/**
 * Every dashboard mutation. Each action: verified session → org → ownership check through an RLS-scoped
 * read (asUser), then the service call (which also filters by org_id).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { asUser, db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { createApiKey, saveProviderKey } from "@/lib/services/orgs";
import { buildEvalSet, correctEvalItem, startEvalRun } from "@/lib/services/evals";
import { buildDataset } from "@/lib/services/datasets";
import { promote, retire, retrain, rerunOnNewBase, setServingEndpoint, startFineTune } from "@/lib/services/training";
import { recordFeedback } from "@/lib/services/feedback";
import { importTraces } from "@/lib/services/traces";
import { resetDemo, runDemoStep, type DemoStep } from "@/lib/services/demo";
import { GraderConfig } from "@/lib/graders";
import { RedactionConfig } from "@/lib/redact";
import { audit } from "@/lib/services/audit";
import type { Task } from "@/lib/types";

async function ctx() {
  const u = await requireUser();
  return { ...u, actor: `user:${u.id}` };
}
async function ownTask(userId: string, taskId: string) {
  const rows = await asUser(userId, (tx) => tx<Task[]>`select * from tasks where id = ${taskId}`);
  if (!rows[0]) throw new Error("task not found");
  return rows[0];
}
async function own(userId: string, table: "eval_sets" | "model_versions" | "traces" | "datasets" | "eval_items", id: string) {
  const rows = await asUser(userId, (tx) => tx.unsafe(`select id from public.${table} where id = $1`, [id]));
  if (!rows[0]) throw new Error("not found");
}
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// ── keys & settings ───────────────────────────────────────────
export async function createKeyAction(_: unknown, f: FormData) {
  const c = await ctx();
  const key = await createApiKey(c.orgId, s(f, "name") || "default", c.actor);
  revalidatePath("/settings");
  return { key };
}

export async function revokeKeyAction(f: FormData) {
  const c = await ctx();
  await asUser(c.id, (tx) => tx`update api_keys set revoked_at = now() where id = ${s(f, "id")}`);
  await audit(c.orgId, c.actor, "api_key.revoked", s(f, "id"));
  revalidatePath("/settings");
}

export async function saveProviderKeyAction(f: FormData) {
  const c = await ctx();
  const provider = z.enum(["openai", "anthropic", "together", "fireworks", "gemini"]).parse(s(f, "provider"));
  const key = s(f, "key");
  if (key.length < 8) throw new Error("key too short");
  await saveProviderKey(c.orgId, provider, key, c.actor);
  revalidatePath("/settings");
}

export async function updateTaskAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  const routing_mode = z.enum(["frontier", "owned", "canary", "fallback"]).parse(s(f, "routing_mode"));
  const canary = z.coerce.number().int().min(0).max(100).parse(s(f, "canary_percent") || task.canary_percent);
  const threshold = z.coerce.number().min(-1).max(1).parse(s(f, "promotion_threshold") || 0);
  const frontier_model = s(f, "frontier_model") || task.frontier_model;
  const frontier_provider = s(f, "frontier_provider") || task.frontier_provider;
  await asUser(c.id, (tx) => tx`update tasks set routing_mode = ${routing_mode}, canary_percent = ${canary}, promotion_threshold = ${threshold / 100},
    frontier_model = ${frontier_model}, frontier_provider = ${frontier_provider} where id = ${task.id}`);
  await audit(c.orgId, c.actor, "task.routing_updated", task.id, { routing_mode, canary, threshold });
  revalidatePath(`/tasks/${task.id}`);
}

export async function updateRedactionAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  const custom = s(f, "custom").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, ...rest] = l.split("=");
    const pattern = rest.join("=");
    new RegExp(pattern); // validate
    return { name: name!.trim(), pattern };
  });
  const cfg = RedactionConfig.parse({ enabled: f.get("enabled") === "on", builtin: f.getAll("builtin").map(String), custom });
  await asUser(c.id, (tx) => tx`update tasks set redaction = ${tx.json(cfg as never)} where id = ${task.id}`);
  revalidatePath(`/tasks/${task.id}`);
}

export async function importAction(_: unknown, f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  const file = f.get("file");
  const text = file instanceof File && file.size ? await file.text() : s(f, "text");
  if (!text) return { message: "nothing to import" };
  const format = (file instanceof File && file.name.endsWith(".csv")) || s(f, "format") === "csv" ? "csv" : "jsonl";
  const r = await importTraces(c.orgId, task, text, format);
  await audit(c.orgId, c.actor, "traces.imported", task.id, { n: r.imported, errors: r.errors.length });
  revalidatePath("/traces");
  return { message: `Imported ${r.imported} traces${r.errors.length ? `, ${r.errors.length} rows rejected (${r.errors.slice(0, 3).join("; ")})` : ""}.` };
}

// ── evaluate ──────────────────────────────────────────────────
export async function buildEvalSetAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  const type = s(f, "grader") as GraderConfig["type"];
  const grader = GraderConfig.parse(
    type === "json" ? { type, schema: task.output_schema ?? undefined } :
    type === "regex" ? { type, pattern: s(f, "pattern") || ".+" } :
    type === "numeric" ? { type, tolerance: Number(s(f, "tolerance") || 0), field: s(f, "field") || undefined } :
    type === "llm_judge" ? { type, rubric: s(f, "rubric") || "The candidate must be equivalent to the reference.", judgeProvider: s(f, "judge_provider") || "openai", judgeModel: s(f, "judge_model") || "gpt-5-mini" } :
    { type: "exact" },
  );
  const r = await buildEvalSet(c.orgId, task.id, { name: s(f, "name") || `${task.slug}-eval`, size: Number(s(f, "size") || 300), grader, onlyWithReference: f.get("only_reference") === "on" });
  revalidatePath(`/tasks/${task.id}`);
  redirect(`/evals/${r.evalSetId}`);
}

export async function startEvalAction(f: FormData) {
  const c = await ctx();
  const setId = s(f, "eval_set_id");
  await own(c.id, "eval_sets", setId);
  const mvId = s(f, "model_version_id");
  if (mvId) {
    const [mv] = await asUser(c.id, (tx) => tx<{ name: string; serving_provider: string; serving_model: string }[]>`select name, serving_provider, serving_model from model_versions where id = ${mvId}`);
    if (!mv?.serving_model) throw new Error("model has no serving endpoint");
    await startEvalRun(c.orgId, setId, { label: mv.name, provider: mv.serving_provider, model: mv.serving_model, modelVersionId: mvId });
  } else {
    const [provider, ...rest] = s(f, "target").split("/");
    await startEvalRun(c.orgId, setId, { label: s(f, "label") || s(f, "target"), provider: provider!, model: rest.join("/") });
  }
  revalidatePath(`/evals/${setId}`);
}

export async function correctEvalItemAction(f: FormData) {
  const c = await ctx();
  await own(c.id, "eval_items", s(f, "item_id"));
  await correctEvalItem(c.orgId, s(f, "item_id"), s(f, "gold"));
  revalidatePath(`/evals/${s(f, "eval_set_id")}`);
}

// ── train / serve ─────────────────────────────────────────────
export async function buildDatasetAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  await buildDataset(c.orgId, task.id, { nearDupThreshold: Number(s(f, "near_dup") || 0.9), requireValidOutput: f.get("require_valid") !== "off" });
  revalidatePath(`/tasks/${task.id}`);
}

export async function startFineTuneAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  await own(c.id, "datasets", s(f, "dataset_id"));
  await startFineTune(c.orgId, task.id, {
    datasetId: s(f, "dataset_id"), baseModel: s(f, "base_model"), actor: c.actor,
    hyperparams: { n_epochs: Number(s(f, "n_epochs") || 3), learning_rate: Number(s(f, "learning_rate") || 1e-5), lora: true },
  });
  revalidatePath(`/tasks/${task.id}`);
}

export async function promoteAction(f: FormData) {
  const c = await ctx();
  await own(c.id, "model_versions", s(f, "model_version_id"));
  await promote(c.orgId, s(f, "model_version_id"), c.actor);
  revalidatePath("/", "layout");
}

export async function retireAction(f: FormData) {
  const c = await ctx();
  await own(c.id, "model_versions", s(f, "model_version_id"));
  await retire(c.orgId, s(f, "model_version_id"), c.actor);
  revalidatePath("/", "layout");
}

export async function setEndpointAction(f: FormData) {
  const c = await ctx();
  await own(c.id, "model_versions", s(f, "model_version_id"));
  await setServingEndpoint(c.orgId, s(f, "model_version_id"), s(f, "endpoint"), c.actor);
  revalidatePath(`/models/${s(f, "model_version_id")}`);
}

export async function retrainAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  await retrain(c.orgId, task.id, c.actor);
  revalidatePath(`/tasks/${task.id}`);
}

export async function newBaseAction(f: FormData) {
  const c = await ctx();
  const task = await ownTask(c.id, s(f, "task_id"));
  await rerunOnNewBase(c.orgId, task.id, s(f, "base_model"), c.actor);
  revalidatePath(`/tasks/${task.id}`);
}

// ── improve ───────────────────────────────────────────────────
export async function feedbackAction(f: FormData) {
  const c = await ctx();
  await own(c.id, "traces", s(f, "trace_id"));
  await recordFeedback(c.orgId, c.actor, {
    trace_id: s(f, "trace_id"), rating: z.enum(["good", "bad"]).parse(s(f, "rating")),
    corrected_output: s(f, "corrected_output") || undefined, note: s(f, "note") || undefined,
  });
  revalidatePath("/inbox");
  revalidatePath(`/traces/${s(f, "trace_id")}`);
}

// ── demo ──────────────────────────────────────────────────────
export async function demoStepAction(f: FormData) {
  const c = await ctx();
  const step = s(f, "step") as DemoStep;
  try {
    const msg = await runDemoStep(c.orgId, step, c.actor);
    await db()`insert into audit_log (org_id, actor, action, meta) values (${c.orgId}, ${c.actor}, 'demo.message', ${db().json({ step, msg } as never)})`;
  } catch (e) {
    // Show the failure on the step's card instead of crashing the page mid-pitch.
    await db()`insert into audit_log (org_id, actor, action, meta) values (${c.orgId}, ${c.actor}, 'demo.error', ${db().json({ step, msg: (e as Error).message.slice(0, 300) } as never)})`;
  }
  revalidatePath("/", "layout");
}

export async function resetDemoAction() {
  const c = await ctx();
  await resetDemo(c.orgId);
  revalidatePath("/", "layout");
}
