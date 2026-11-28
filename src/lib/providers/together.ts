import { ProviderError, type FineTuneParams, type FineTuneStatus, type TrainingProvider } from "./types";

/**
 * Together AI managed LoRA fine-tuning. Endpoints and fields verified against docs.together.ai on
 * 2026-11-28 (see docs/DECISIONS.md D1–D7).
 */
const API = "https://api.together.ai/v1";

export class TogetherTrainingProvider implements TrainingProvider {
  readonly name = "together";
  readonly simulated = false;
  constructor(private apiKey: string) {}

  private async req(path: string, init: RequestInit = {}) {
    const res = await fetch(`${API}${path}`, { ...init, headers: { authorization: `Bearer ${this.apiKey}`, ...(init.headers ?? {}) } });
    if (!res.ok) throw new ProviderError(`together ${path} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 400)}`, res.status, "together");
    return res;
  }

  async uploadTrainingFile(jsonl: string, fileName: string) {
    const form = new FormData();
    form.set("purpose", "fine-tune");
    form.set("file_name", fileName);
    form.set("file", new Blob([jsonl], { type: "application/jsonl" }), fileName);
    const res = await this.req("/files/upload", { method: "POST", body: form });
    const j = (await res.json()) as { id: string };
    return { fileId: j.id };
  }

  async fileStatus(fileId: string) {
    const j = (await (await this.req(`/files/${fileId}`)).json()) as { processing_status?: string; validation_report?: { error?: string } };
    switch (j.processing_status) {
      case "COMPLETED": return { status: "ready" as const };
      case "INVALID_FORMAT": return { status: "invalid" as const, error: j.validation_report?.error };
      case "FAILED": return { status: "failed" as const, error: "file processing failed" };
      default: return { status: "processing" as const };
    }
  }

  async createFineTune(p: FineTuneParams) {
    const res = await this.req("/fine-tunes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        training_file: p.fileId,
        model: p.baseModel,
        n_epochs: p.hyperparams.n_epochs,
        learning_rate: p.hyperparams.learning_rate,
        lora: p.hyperparams.lora,
        ...(p.hyperparams.lora_r ? { lora_r: p.hyperparams.lora_r } : {}),
        train_on_inputs: p.hyperparams.train_on_inputs ?? "auto",
        n_checkpoints: p.hyperparams.n_checkpoints ?? 1,
        suffix: p.suffix.slice(0, 64),
      }),
    });
    const j = (await res.json()) as { id: string };
    return { jobId: j.id };
  }

  async getFineTune(jobId: string): Promise<FineTuneStatus> {
    const j = (await (await this.req(`/fine-tunes/${jobId}`)).json()) as Record<string, unknown> & { status: string };
    const s = j.status;
    const state: FineTuneStatus["state"] =
      s === "completed" ? "completed" : s === "error" ? "failed" : s === "cancelled" || s === "cancel_requested" ? "cancelled" : s === "pending" || s === "queued" ? "pending" : "running";
    return {
      state,
      providerStatus: s,
      // Fine-tuned models are served from a dedicated endpoint (DECISIONS D3): an operator deploys
      // `model_object_name` and records the endpoint string in the registry.
      needsDeployment: state === "completed",
      modelRef: {
        model_output_name: j.model_output_name,
        model_object_id: j.model_object_id,
        model_object_name: j.model_object_name,
      },
      trainingTokens: typeof j.token_count === "number" ? j.token_count : undefined,
      trainingCostUsd: typeof j.total_price === "number" ? j.total_price : undefined,
      error: state === "failed" ? JSON.stringify(j.error ?? "fine-tune failed").slice(0, 500) : undefined,
    };
  }

  async cancel(jobId: string) { await this.req(`/fine-tunes/${jobId}/cancel`, { method: "POST" }); }

  async downloadWeights(jobId: string, kind: "adapter" | "merged") {
    const res = await this.req(`/finetune/download?ft_id=${encodeURIComponent(jobId)}&checkpoint=${kind}`);
    if (!res.body) throw new ProviderError("empty download", 502, "together");
    return { body: res.body, fileName: `${jobId}-${kind}.tar.zst`, contentType: res.headers.get("content-type") ?? "application/octet-stream" };
  }
}
