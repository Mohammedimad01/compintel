import { db } from "@/lib/db";
import { getTrainingProvider } from "@/lib/providers/registry";
import { findBaseModel } from "@/lib/models/catalog";
import { PRICES, TOGETHER_H100, type CostModel } from "@/lib/pricing";
import { buildDataset, datasetJsonl } from "./datasets";
import { startEvalRun } from "./evals";
import { audit } from "./audit";
import type { Job, ModelVersion, Task } from "@/lib/types";

export type Hyperparams = { n_epochs: number; learning_rate: number; lora: boolean; lora_r?: number; train_on_inputs?: "auto" | boolean; n_checkpoints?: number };
export const DEFAULT_HP: Hyperparams = { n_epochs: 3, learning_rate: 1e-5, lora: true, train_on_inputs: "auto", n_checkpoints: 1 };

export async function startFineTune(orgId: string, taskId: string, opts: {
  datasetId: string; baseModel: string; hyperparams?: Partial<Hyperparams>;
  purpose?: ModelVersion["purpose"]; parentVersionId?: string | null; gate?: boolean; actor?: string;
}) {
  const sql = db();
  const base = findBaseModel(opts.baseModel);
  if (!base) throw new Error(`unknown base model ${opts.baseModel}`);
  const [task] = await sql<Task[]>`select * from tasks where id = ${taskId} and org_id = ${orgId}`;
  if (!task) throw new Error("task not found");
  const [ds] = await sql<{ version: number }[]>`select version from datasets where id = ${opts.datasetId} and org_id = ${orgId}`;
  if (!ds) throw new Error("dataset not found");
  const hp = { ...DEFAULT_HP, ...(opts.hyperparams ?? {}), ...(base.loraDefaultRank ? { lora_r: opts.hyperparams?.lora_r ?? base.loraDefaultRank } : {}) };
  const [cnt] = await sql<{ n: number }[]>`select count(*)::int n from model_versions where task_id = ${taskId}`;
  const name = `${task.slug}-v${cnt!.n + 1}`;
  const [mv] = await sql<{ id: string }[]>`
    insert into model_versions (org_id, task_id, name, training_provider, base_model, base_model_license, dataset_id, hyperparams, status, purpose, parent_version_id, is_simulated)
    values (${orgId}, ${taskId}, ${name}, ${base.provider}, ${base.id}, ${base.license}, ${opts.datasetId}, ${sql.json({ ...hp, dataset_version: ds.version } as never)},
      'training', ${opts.purpose ?? "train"}, ${opts.parentVersionId ?? null}, ${base.provider === "mock"})
    returning id`;
  await sql`insert into jobs (org_id, kind, payload) values (${orgId}, 'fine_tune', ${sql.json({ model_version_id: mv!.id, gate: opts.gate ?? false } as never)})`;
  await audit(orgId, opts.actor ?? "system", "fine_tune.start", mv!.id, { base_model: base.id, dataset_id: opts.datasetId, purpose: opts.purpose ?? "train" });
  return { modelVersionId: mv!.id, name };
}

function defaultCostModel(servingProvider: string): CostModel {
  // Together serves fine-tunes on dedicated endpoints (DECISIONS D3/D4).
  if (servingProvider === "together-dedicated") return TOGETHER_H100;
  // Simulation: assume per-token LoRA hosting at the base model's serverless rate. Labelled as an assumption.
  return { ...PRICES["together/Qwen/Qwen3.5-9B"]!, source: "ASSUMPTION (simulation): per-token LoRA hosting at Qwen3.5-9B serverless rate" };
}

/** Fine-tune state machine: upload → file_wait → create → poll → (eval). Returns true when finished. */
export async function advanceFineTune(job: Job): Promise<boolean> {
  const sql = db();
  const mvId = job.payload.model_version_id as string;
  const [mv] = await sql<ModelVersion[]>`select * from model_versions where id = ${mvId} and org_id = ${job.org_id}`;
  if (!mv) throw new Error("model version not found");
  const tp = await getTrainingProvider(job.org_id, mv.training_provider);
  const step = (job.state.step as string | undefined) ?? "upload";
  const save = (state: Record<string, unknown>) => sql`update jobs set state = ${sql.json(state as never)} where id = ${job.id}`;

  if (step === "upload") {
    const jsonl = await datasetJsonl(job.org_id, mv.dataset_id!);
    const { fileId } = await tp.uploadTrainingFile(jsonl, `${mv.name}.jsonl`);
    await sql`update model_versions set provider_file_id = ${fileId} where id = ${mvId}`;
    await save({ step: "file_wait" });
    return false;
  }
  if (step === "file_wait") {
    const fs = await tp.fileStatus(mv.provider_file_id!);
    if (fs.status === "processing") return false;
    if (fs.status !== "ready") {
      await sql`update model_versions set status = 'failed', error = ${fs.error ?? fs.status} where id = ${mvId}`;
      throw new Error(`training file rejected: ${fs.error ?? fs.status}`);
    }
    await save({ step: "create" });
    return false;
  }
  if (step === "create") {
    const hp = mv.hyperparams as unknown as Hyperparams;
    const { jobId } = await tp.createFineTune({ fileId: mv.provider_file_id!, baseModel: mv.base_model, suffix: mv.name, hyperparams: hp });
    await sql`update model_versions set provider_job_id = ${jobId} where id = ${mvId}`;
    await save({ step: "poll" });
    return false;
  }
  if (step === "poll") {
    const st = await tp.getFineTune(mv.provider_job_id!);
    await save({ step: "poll", provider_status: st.providerStatus });
    if (st.state === "pending" || st.state === "running") return false;
    if (st.state !== "completed") {
      await sql`update model_versions set status = 'failed', error = ${st.error ?? st.providerStatus} where id = ${mvId}`;
      await audit(job.org_id, "system", "fine_tune.failed", mvId, { status: st.providerStatus });
      return true;
    }
    const servingProvider = st.servingProvider ?? (st.needsDeployment ? "together-dedicated" : mv.training_provider);
    await sql`update model_versions set
        provider_model_ref = ${sql.json((st.modelRef ?? {}) as never)},
        training_tokens = ${st.trainingTokens ?? null}, training_cost_usd = ${st.trainingCostUsd ?? null},
        serving_provider = ${servingProvider}, serving_model = ${st.servingModel ?? null},
        cost_model = ${sql.json(defaultCostModel(servingProvider) as never)},
        status = ${st.servingModel ? "candidate" : "needs_deployment"}
      where id = ${mvId}`;
    await audit(job.org_id, "system", "fine_tune.completed", mvId, { serving_model: st.servingModel ?? null });
    if (st.servingModel) await queueModelEval(job.org_id, mvId, Boolean(job.payload.gate));
    return true;
  }
  throw new Error(`unknown step ${step}`);
}

/** Operator records the dedicated endpoint for a Together fine-tune (DECISIONS D3), which unlocks eval + promotion. */
export async function setServingEndpoint(orgId: string, mvId: string, endpoint: string, actor: string) {
  const sql = db();
  const rows = await sql<{ id: string; gate_required: boolean }[]>`
    update model_versions set serving_model = ${endpoint}, status = 'candidate'
    where id = ${mvId} and org_id = ${orgId} and status in ('needs_deployment','candidate')
    returning id, (purpose = 'retrain') gate_required`;
  if (!rows[0]) throw new Error("model version not awaiting deployment");
  await audit(orgId, actor, "model.endpoint_set", mvId, { endpoint });
  await queueModelEval(orgId, mvId, rows[0].gate_required);
}

async function queueModelEval(orgId: string, mvId: string, gate: boolean) {
  const sql = db();
  const [mv] = await sql<(ModelVersion & { primary_eval_set_id: string | null })[]>`
    select m.*, t.primary_eval_set_id from model_versions m join tasks t on t.id = m.task_id where m.id = ${mvId}`;
  if (!mv?.primary_eval_set_id || !mv.serving_provider || !mv.serving_model) return;
  await startEvalRun(orgId, mv.primary_eval_set_id, { label: mv.name, provider: mv.serving_provider, model: mv.serving_model, modelVersionId: mvId }, { gate_model_version_id: gate ? mvId : null });
}

/**
 * Eval gate: a retrained version is promoted only if it beats the current promoted version on the
 * primary eval set by ≥ task.promotion_threshold. Called when the version's eval run finishes.
 */
export async function runGate(orgId: string, mvId: string) {
  const sql = db();
  const [mv] = await sql<ModelVersion[]>`select * from model_versions where id = ${mvId} and org_id = ${orgId}`;
  const [task] = await sql<Task[]>`select * from tasks where id = ${mv!.task_id}`;
  const setId = task!.primary_eval_set_id!;
  const score = mv!.eval_scores[setId]?.score ?? 0;
  let baselineScore: number | null = null;
  let baseline = "none";
  if (task!.promoted_model_version_id && task!.promoted_model_version_id !== mvId) {
    const [cur] = await sql<ModelVersion[]>`select * from model_versions where id = ${task!.promoted_model_version_id}`;
    baselineScore = cur?.eval_scores[setId]?.score ?? null;
    baseline = cur?.name ?? "current";
  }
  const threshold = Number(task!.promotion_threshold);
  const delta = baselineScore == null ? null : score - baselineScore;
  // "beats the current version by at least the threshold": strictly better AND delta ≥ threshold
  const decision = baselineScore == null ? "no_baseline" : delta! > 0 && delta! >= threshold ? "promoted" : "rejected";
  const gate = { required: true, baseline, baseline_score: baselineScore, score, delta, threshold, decision } as const;
  await sql`update model_versions set gate = ${sql.json(gate as never)} where id = ${mvId}`;
  await audit(orgId, "system", "gate.evaluated", mvId, gate);
  if (decision === "promoted") await promote(orgId, mvId, "system:gate");
  return gate;
}

export async function promote(orgId: string, mvId: string, actor: string) {
  const sql = db();
  await sql.begin(async (tx) => {
    const [mv] = await tx<ModelVersion[]>`select * from model_versions where id = ${mvId} and org_id = ${orgId} for update`;
    if (!mv) throw new Error("model version not found");
    if (!mv.serving_model) throw new Error("model has no serving endpoint yet");
    await tx`update model_versions set status = 'candidate' where task_id = ${mv.task_id} and status = 'promoted' and id <> ${mvId}`;
    await tx`update model_versions set status = 'promoted' where id = ${mvId}`;
    await tx`update tasks set promoted_model_version_id = ${mvId},
      routing_mode = case when routing_mode = 'frontier' then 'fallback' else routing_mode end
      where id = ${mv.task_id}`;
  });
  await audit(orgId, actor, "model.promoted", mvId);
}

export async function retire(orgId: string, mvId: string, actor: string) {
  const sql = db();
  await sql`update tasks set promoted_model_version_id = null, routing_mode = 'frontier' where promoted_model_version_id = ${mvId} and org_id = ${orgId}`;
  await sql`update model_versions set status = 'retired' where id = ${mvId} and org_id = ${orgId}`;
  await audit(orgId, actor, "model.retired", mvId);
}

/** Production failures → improvement: new dataset version (with corrections) → fine-tune → eval gate → promote. */
export async function retrain(orgId: string, taskId: string, actor: string) {
  const sql = db();
  const [task] = await sql<Task[]>`select * from tasks where id = ${taskId} and org_id = ${orgId}`;
  if (!task?.promoted_model_version_id) throw new Error("retrain needs a promoted model to improve on");
  const [cur] = await sql<ModelVersion[]>`select * from model_versions where id = ${task.promoted_model_version_id}`;
  const ds = await buildDataset(orgId, taskId);
  const { n_epochs, learning_rate, lora, lora_r, train_on_inputs, n_checkpoints } = cur!.hyperparams as unknown as Hyperparams;
  const ft = await startFineTune(orgId, taskId, {
    datasetId: ds.datasetId, baseModel: cur!.base_model, hyperparams: { n_epochs, learning_rate, lora, lora_r, train_on_inputs, n_checkpoints },
    purpose: "retrain", parentVersionId: cur!.id, gate: true, actor,
  });
  return { ...ft, dataset: ds };
}

/** Carry forward: same latest dataset + eval set, newly selected base model, compared against the current owned model. */
export async function rerunOnNewBase(orgId: string, taskId: string, baseModel: string, actor: string) {
  const sql = db();
  const [task] = await sql<Task[]>`select * from tasks where id = ${taskId} and org_id = ${orgId}`;
  const [latest] = await sql<{ id: string }[]>`select id from datasets where task_id = ${taskId} and org_id = ${orgId} order by version desc limit 1`;
  const datasetId = latest?.id ?? (await buildDataset(orgId, taskId)).datasetId;
  return startFineTune(orgId, taskId, { datasetId, baseModel, purpose: "new_base", parentVersionId: task?.promoted_model_version_id ?? null, gate: false, actor });
}
