import crypto from "node:crypto";
import { estimateTokens, ProviderError, type ChatRequest, type ChatResult, type InferenceProvider, type TrainingProvider, type FineTuneParams, type FineTuneStatus } from "./types";
import { heuristicTriage } from "@/lib/synthetic/heuristics";
import { predictNb, trainNb, type NbModel } from "@/lib/synthetic/nb-model";
import { blobs } from "@/lib/storage";

/**
 * Offline simulation provider. Models:
 *  - frontier-sim     rule-based extractor standing in for the frontier model
 *  - base-small-sim   weaker rules standing in for an untuned small open model
 *  - broken-json-sim  emits malformed JSON (exercises the fallback router)
 *  - nb:<job_id>      Naive Bayes model trained by MockTrainingProvider
 * Every result is flagged simulated; tokens are chars/4 estimates.
 */
const modelCache = new Map<string, NbModel>();

async function loadNb(jobId: string): Promise<NbModel> {
  const hit = modelCache.get(jobId);
  if (hit) return hit;
  const raw = await blobs().get("models", `mock/${jobId}.json`);
  if (!raw) throw new ProviderError(`mock model ${jobId} not found`, 404, "mock");
  const m = JSON.parse(Buffer.from(raw).toString("utf8")) as NbModel;
  modelCache.set(jobId, m);
  return m;
}

export class MockInferenceProvider implements InferenceProvider {
  readonly name = "mock";
  readonly simulated = true;

  async chat(req: ChatRequest): Promise<ChatResult> {
    const t0 = performance.now();
    const user = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    let content: string;
    if (req.model === "frontier-sim") content = JSON.stringify(heuristicTriage(user, "strong"));
    else if (req.model === "base-small-sim") content = "```json\n" + JSON.stringify(heuristicTriage(user, "weak")) + "\n```";
    else if (req.model === "broken-json-sim") content = `{"category": "billing", "priority": `;
    else if (req.model === "judge-sim") content = judgeSim(req);
    else if (req.model.startsWith("nb:")) content = predictNb(await loadNb(req.model.slice(3)), user);
    else throw new ProviderError(`unknown mock model ${req.model}`, 404, "mock");
    return {
      content,
      promptTokens: estimateTokens(req.messages.map((m) => m.content).join("\n")),
      completionTokens: estimateTokens(content),
      tokensEstimated: true,
      latencyMs: Math.round(performance.now() - t0),
      finishReason: "stop",
    };
  }

  async *chatStream(req: ChatRequest): AsyncGenerator<string, ChatResult, void> {
    const r = await this.chat(req);
    for (let i = 0; i < r.content.length; i += 16) yield r.content.slice(i, i + 16);
    return r;
  }
}

/** Simulated judge: passes when the candidate's JSON equals the reference after normalisation. */
function judgeSim(req: ChatRequest): string {
  const text = req.messages.map((m) => m.content).join("\n");
  const cand = text.match(/<candidate>([\s\S]*?)<\/candidate>/)?.[1]?.trim() ?? "";
  const ref = text.match(/<reference>([\s\S]*?)<\/reference>/)?.[1]?.trim() ?? "";
  const norm = (s: string) => { try { return JSON.stringify(JSON.parse(s)); } catch { return s.replace(/\s+/g, " "); } };
  const ok = norm(cand) === norm(ref);
  return JSON.stringify({ score: ok ? 1 : 0, reason: ok ? "matches reference (simulated judge)" : "differs from reference (simulated judge)" });
}

type MockJob = { id: string; fileId: string; baseModel: string; createdAt: number; polls: number; suffix: string; epochs: number };

/** Simulated fine-tuning: trains a Naive Bayes model on the uploaded JSONL after a few polls. */
export class MockTrainingProvider implements TrainingProvider {
  readonly name = "mock";
  readonly simulated = true;
  constructor(private pollsToComplete = 2) {}

  async uploadTrainingFile(jsonl: string) {
    const fileId = `mockfile-${crypto.randomUUID()}`;
    await blobs().put("models", `mock/files/${fileId}.jsonl`, jsonl, "application/jsonl");
    return { fileId };
  }
  async fileStatus() { return { status: "ready" as const }; }

  async createFineTune(p: FineTuneParams) {
    const id = `mockft-${crypto.randomUUID()}`;
    const job: MockJob = { id, fileId: p.fileId, baseModel: p.baseModel, createdAt: Date.now(), polls: 0, suffix: p.suffix, epochs: p.hyperparams.n_epochs };
    await blobs().put("models", `mock/jobs/${id}.json`, JSON.stringify(job));
    return { jobId: id };
  }

  async getFineTune(jobId: string): Promise<FineTuneStatus> {
    const raw = await blobs().get("models", `mock/jobs/${jobId}.json`);
    if (!raw) return { state: "failed", providerStatus: "error", error: "job not found" };
    const job = JSON.parse(Buffer.from(raw).toString()) as MockJob;
    job.polls++;
    await blobs().put("models", `mock/jobs/${jobId}.json`, JSON.stringify(job));
    if (job.polls < this.pollsToComplete) return { state: job.polls === 1 ? "pending" : "running", providerStatus: job.polls === 1 ? "queued" : "running" };
    const file = await blobs().get("models", `mock/files/${job.fileId}.jsonl`);
    const lines = Buffer.from(file ?? new Uint8Array()).toString("utf8").split("\n").filter(Boolean);
    const examples = lines.map((l) => {
      const { messages } = JSON.parse(l) as { messages: { role: string; content: string }[] };
      return { input: messages.find((m) => m.role === "user")?.content ?? "", target: messages.find((m) => m.role === "assistant")?.content ?? "" };
    });
    const newer = job.baseModel.endsWith("-v2");
    const model = trainNb(examples, newer ? { ngrams: 2, alpha: 0.3 } : { ngrams: 1, alpha: 1 });
    await blobs().put("models", `mock/${jobId}.json`, JSON.stringify(model));
    const tokens = lines.reduce((s, l) => s + estimateTokens(l), 0) * job.epochs;
    return {
      state: "completed",
      providerStatus: "completed",
      servingProvider: "mock",
      servingModel: `nb:${jobId}`,
      modelRef: { simulated: true, examples: examples.length },
      trainingTokens: tokens,
      trainingCostUsd: Math.max(4, (tokens / 1e6) * 0.34),
    };
  }

  async cancel() {}

  async downloadWeights(jobId: string) {
    const raw = await blobs().get("models", `mock/${jobId}.json`);
    if (!raw) throw new ProviderError("weights not found", 404, "mock");
    return { body: raw, fileName: `${jobId}-SIMULATED-nb-model.json`, contentType: "application/json" };
  }
}
