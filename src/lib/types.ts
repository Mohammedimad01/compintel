import type { ChatMessage, RedactionConfig } from "@/lib/redact";
import type { CostModel } from "@/lib/pricing";

export type RoutingMode = "frontier" | "owned" | "canary" | "fallback";

export type Task = {
  id: string; org_id: string; slug: string; name: string;
  frontier_provider: string; frontier_model: string;
  output_schema: Record<string, unknown> | null;
  routing_mode: RoutingMode; canary_percent: number;
  promoted_model_version_id: string | null;
  promotion_threshold: number;
  primary_eval_set_id: string | null;
  redaction: RedactionConfig;
  created_at: Date;
};

export type ModelVersion = {
  id: string; org_id: string; task_id: string; name: string;
  training_provider: string; base_model: string; base_model_license: string;
  dataset_id: string | null; hyperparams: Record<string, unknown>;
  provider_file_id: string | null; provider_job_id: string | null;
  provider_model_ref: Record<string, unknown> | null;
  serving_provider: string | null; serving_model: string | null;
  cost_model: CostModel | null;
  training_cost_usd: number | null; training_tokens: number | null;
  status: "training" | "needs_deployment" | "candidate" | "promoted" | "retired" | "failed";
  eval_scores: Record<string, { score: number; run_id: string }>;
  parent_version_id: string | null;
  gate: { required: boolean; baseline: string; baseline_score: number | null; score: number; delta: number | null; threshold: number; decision: "promoted" | "rejected" | "no_baseline" } | null;
  purpose: "train" | "retrain" | "new_base";
  is_simulated: boolean; error: string | null; created_at: Date;
};

export type Trace = {
  id: string; org_id: string; task_id: string | null; source: string;
  messages: ChatMessage[]; output: string | null; provider: string | null; model: string | null;
  model_version_id: string | null; prompt_tokens: number | null; completion_tokens: number | null;
  latency_ms: number | null; cost_usd: number | null; routing: Record<string, unknown> | null;
  status: "ok" | "error" | "validation_failed" | "fallback"; error: string | null;
  feedback: "good" | "bad" | null; reference_output: string | null; corrected_output: string | null; feedback_note: string | null;
  input_hash: string; is_synthetic: boolean; is_simulated: boolean; created_at: Date;
};

export type Job = {
  id: string; org_id: string; kind: "fine_tune" | "eval_run";
  status: "queued" | "running" | "succeeded" | "failed";
  payload: Record<string, unknown>; state: Record<string, unknown>;
  attempts: number; error: string | null; created_at: Date; updated_at: Date;
};
