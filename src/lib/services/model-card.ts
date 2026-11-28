import { db } from "@/lib/db";
import { findBaseModel } from "@/lib/models/catalog";
import type { ModelVersion, Task } from "@/lib/types";

export async function modelCard(orgId: string, mvId: string): Promise<string> {
  const sql = db();
  const [mv] = await sql<ModelVersion[]>`select * from model_versions where id = ${mvId} and org_id = ${orgId}`;
  if (!mv) throw new Error("not found");
  const [task] = await sql<Task[]>`select * from tasks where id = ${mv.task_id}`;
  const [ds] = mv.dataset_id ? await sql<{ version: number; n_examples: number; n_corrections: number; leakage_report: Record<string, unknown>; created_at: Date }[]>`select version, n_examples, n_corrections, leakage_report, created_at from datasets where id = ${mv.dataset_id}` : [];
  const runs = await sql<{ label: string; score: number | null; n_total: number; n_passed: number; cost_per_1k: number | null; p50_ms: number | null; p95_ms: number | null; is_simulated: boolean; finished_at: Date | null; eval_set: string }[]>`
    select r.label, r.score, r.n_total, r.n_passed, r.cost_per_1k, r.p50_ms, r.p95_ms, r.is_simulated, r.finished_at, s.name eval_set
    from eval_runs r join eval_sets s on s.id = r.eval_set_id
    where r.model_version_id = ${mvId} and r.status = 'succeeded' order by r.created_at`;
  const base = findBaseModel(mv.base_model);
  const sim = mv.is_simulated ? "\n> **SIMULATED.** This model was produced by the offline simulation provider, not by a real fine-tune.\n" : "";
  return `# Model card: ${mv.name}
${sim}
| Field | Value |
|---|---|
| Task | ${task?.name} (\`${task?.slug}\`) |
| Status | ${mv.status} |
| Base model | \`${mv.base_model}\` |
| Base model licence | ${mv.base_model_license}${base?.licenseUrl ? ` ([terms](${base.licenseUrl}))` : ""}${base && !base.licenseVerified ? " *(confirm on the model card before redistribution)*" : ""} |
| Training provider | ${mv.training_provider} (job \`${mv.provider_job_id ?? "-"}\`) |
| Method | Supervised fine-tuning${(mv.hyperparams as { lora?: boolean }).lora ? " with LoRA" : ""} |
| Hyperparameters | \`${JSON.stringify(mv.hyperparams)}\` |
| Dataset | ${ds ? `v${ds.version}: ${ds.n_examples} examples (${ds.n_corrections} human corrections), built ${ds.created_at.toISOString()}` : "-"} |
| Eval hold-out | ${ds ? `${(ds.leakage_report as { eval_items_held_out?: number }).eval_items_held_out ?? "?"} eval items excluded; ${(ds.leakage_report as { excluded_eval_near_dup?: number }).excluded_eval_near_dup ?? 0} near-duplicates removed` : "-"} |
| Training tokens / cost | ${mv.training_tokens ?? "-"} / ${mv.training_cost_usd != null ? `$${Number(mv.training_cost_usd).toFixed(2)}` : "-"} |
| Serving | ${mv.serving_provider ?? "-"} \`${mv.serving_model ?? "-"}\` |
| Created | ${mv.created_at.toISOString()} |

## Evaluation results

| Eval set | Score | Passed | Cost / 1k req | p50 / p95 latency | Simulated |
|---|---|---|---|---|---|
${runs.map((r) => `| ${r.eval_set} | ${r.score != null ? (r.score * 100).toFixed(1) + "%" : "-"} | ${r.n_passed}/${r.n_total} | ${r.cost_per_1k != null ? "$" + Number(r.cost_per_1k).toFixed(4) : "fixed capacity"} | ${r.p50_ms ?? "-"} / ${r.p95_ms ?? "-"} ms | ${r.is_simulated ? "yes" : "no"} |`).join("\n") || "| - | - | - | - | - | - |"}
${mv.gate ? `\n## Promotion gate\n\nScore ${(mv.gate.score * 100).toFixed(1)}% vs ${mv.gate.baseline} ${mv.gate.baseline_score != null ? (mv.gate.baseline_score * 100).toFixed(1) + "%" : "n/a"}, threshold ${mv.gate.threshold}: **${mv.gate.decision}**.\n` : ""}
## Ownership

The adapter weights belong to the customer. Download them from the registry ("Export weights"), and use them
under the base model licence above. Every number in this card comes from recorded runs in the registry.
`;
}
