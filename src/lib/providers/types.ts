import type { ChatMessage } from "@/lib/redact";

export type ChatRequest = {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  response_format?: unknown;
  /** Extra OpenAI-compatible params passed through untouched. */
  extra?: Record<string, unknown>;
};

export type ChatResult = {
  content: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  /** true when the provider gave no usage and we estimated (chars/4). Shown as "estimated". */
  tokensEstimated: boolean;
  finishReason?: string;
};

export interface InferenceProvider {
  readonly name: string;
  /** Simulated providers never call a real model. Everything they produce is labelled SIMULATED. */
  readonly simulated: boolean;
  chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResult>;
  /** Yields content deltas; the generator's return value is the final result with usage. */
  chatStream(req: ChatRequest, signal?: AbortSignal): AsyncGenerator<string, ChatResult, void>;
}

export type FileStatus = { status: "processing" | "ready" | "invalid" | "failed"; error?: string };

export type FineTuneParams = {
  fileId: string;
  baseModel: string;
  suffix: string;
  hyperparams: { n_epochs: number; learning_rate: number; lora: boolean; lora_r?: number; train_on_inputs?: "auto" | boolean; n_checkpoints?: number };
};

export type FineTuneStatus = {
  state: "pending" | "running" | "completed" | "failed" | "cancelled";
  providerStatus: string;
  /** Model id usable for inference, when the provider serves it directly. */
  servingModel?: string;
  servingProvider?: string;
  /** Provider needs an explicit deployment step (e.g. Together dedicated endpoints). */
  needsDeployment?: boolean;
  modelRef?: Record<string, unknown>;
  trainingTokens?: number;
  trainingCostUsd?: number;
  error?: string;
};

export interface TrainingProvider {
  readonly name: string;
  readonly simulated: boolean;
  uploadTrainingFile(jsonl: string, fileName: string): Promise<{ fileId: string }>;
  fileStatus(fileId: string): Promise<FileStatus>;
  createFineTune(p: FineTuneParams): Promise<{ jobId: string }>;
  getFineTune(jobId: string): Promise<FineTuneStatus>;
  cancel(jobId: string): Promise<void>;
  /** Streams the provider's weights archive (adapter or merged), if the provider allows export. */
  downloadWeights(jobId: string, kind: "adapter" | "merged"): Promise<{ body: ReadableStream<Uint8Array> | Uint8Array; fileName: string; contentType: string }>;
}

export class ProviderError extends Error {
  constructor(message: string, public status?: number, public provider?: string) { super(message); }
}
export class NotImplementedError extends Error {}

export const estimateTokens = (s: string) => Math.max(1, Math.ceil(s.length / 4));
