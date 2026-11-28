import { ProviderError, estimateTokens, type ChatRequest, type ChatResult, type InferenceProvider } from "./types";

/**
 * Works for any OpenAI-compatible Chat Completions API: OpenAI, Together (serverless and dedicated
 * endpoints), Fireworks. Keys are passed in, never read from logs or persisted here.
 */
export class OpenAICompatibleProvider implements InferenceProvider {
  readonly simulated = false;
  constructor(readonly name: string, private baseUrl: string, private apiKey: string) {}

  private body(req: ChatRequest, stream: boolean) {
    return JSON.stringify({
      ...(req.extra ?? {}),
      model: req.model,
      messages: req.messages,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.max_tokens !== undefined ? { max_tokens: req.max_tokens } : {}),
      ...(req.response_format !== undefined ? { response_format: req.response_format } : {}),
      stream,
      ...(stream ? { stream_options: { include_usage: true } } : {}),
    });
  }

  private async post(req: ChatRequest, stream: boolean, signal?: AbortSignal) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: this.body(req, stream),
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderError(`${this.name} ${res.status}: ${text.slice(0, 500)}`, res.status, this.name);
    }
    return res;
  }

  async chat(req: ChatRequest, signal?: AbortSignal): Promise<ChatResult> {
    const t0 = performance.now();
    const res = await this.post(req, false, signal);
    const json = (await res.json()) as {
      choices?: { message?: { content?: string | null }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const latencyMs = Math.round(performance.now() - t0);
    const content = json.choices?.[0]?.message?.content ?? "";
    const pt = json.usage?.prompt_tokens, ct = billableCompletion(json.usage);
    return {
      content,
      promptTokens: pt ?? estimateTokens(req.messages.map((m) => m.content).join("\n")),
      completionTokens: ct ?? estimateTokens(content),
      tokensEstimated: pt === undefined || ct === undefined,
      latencyMs,
      finishReason: json.choices?.[0]?.finish_reason,
    };
  }

  async *chatStream(req: ChatRequest, signal?: AbortSignal): AsyncGenerator<string, ChatResult, void> {
    const t0 = performance.now();
    const res = await this.post(req, true, signal);
    if (!res.body) throw new ProviderError(`${this.name}: empty stream`, 502, this.name);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", content = "", pt: number | undefined, ct: number | undefined, finish: string | undefined;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const j = JSON.parse(data) as {
            choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null;
          };
          const d = j.choices?.[0]?.delta?.content;
          if (d) { content += d; yield d; }
          if (j.choices?.[0]?.finish_reason) finish = j.choices[0].finish_reason ?? undefined;
          if (j.usage) { pt = j.usage.prompt_tokens ?? pt; ct = billableCompletion(j.usage) ?? ct; }
        } catch { /* ignore keep-alives / partial lines */ }
      }
    }
    return {
      content,
      promptTokens: pt ?? estimateTokens(req.messages.map((m) => m.content).join("\n")),
      completionTokens: ct ?? estimateTokens(content),
      tokensEstimated: pt === undefined || ct === undefined,
      latencyMs: Math.round(performance.now() - t0),
      finishReason: finish,
    };
  }
}

/**
 * Billable output tokens. Some providers (verified for Gemini, 2026-11-28) bill hidden "thinking" tokens
 * but leave them out of completion_tokens; total_tokens includes them. So output = total − prompt when larger.
 */
export function billableCompletion(u?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null) {
  if (!u || u.completion_tokens === undefined) return undefined;
  if (u.total_tokens !== undefined && u.prompt_tokens !== undefined) return Math.max(u.completion_tokens, u.total_tokens - u.prompt_tokens);
  return u.completion_tokens;
}

export const BASE_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  together: "https://api.together.ai/v1",
  // Fine-tuned models on dedicated endpoints (docs.together.ai/docs/fine-tuning/deployment)
  "together-dedicated": "https://api-inference.together.ai/v1",
  fireworks: "https://api.fireworks.ai/inference/v1",
  // Gemini OpenAI-compatible endpoint (ai.google.dev/gemini-api/docs/openai, verified 2026-11-28)
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
};
