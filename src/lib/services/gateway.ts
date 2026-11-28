import crypto from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { getInferenceProvider } from "@/lib/providers/registry";
import type { ChatRequest, ChatResult, InferenceProvider } from "@/lib/providers/types";
import { priceFor, tokenCost } from "@/lib/pricing";
import { decideRoute, validateOutput, type RouteDecision } from "./routing";
import { insertTrace } from "./traces";
import type { ModelVersion, Task } from "@/lib/types";

export const ChatBody = z.object({
  model: z.string().min(1),
  messages: z.array(z.object({
    role: z.enum(["system", "user", "assistant", "tool", "developer"]),
    content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough())]),
  }).passthrough()).min(1),
  stream: z.boolean().optional(),
  stream_options: z.object({ include_usage: z.boolean().optional() }).optional(),
  temperature: z.number().optional(),
  max_tokens: z.number().int().positive().optional(),
  max_completion_tokens: z.number().int().positive().optional(),
  response_format: z.unknown().optional(),
}).passthrough();
export type ChatBody = z.infer<typeof ChatBody>;

export class GatewayError extends Error {
  constructor(message: string, public status: number, public code = "gateway_error") { super(message); }
}

export async function authenticateApiKey(authorization: string | null) {
  const key = authorization?.replace(/^Bearer\s+/i, "").trim();
  if (!key || !/^oyi_(test|live)_[a-f0-9]{32}$/.test(key)) return null;
  const rows = await db()<{ id: string; org_id: string; prefix: string }[]>`
    update api_keys set last_used_at = now()
    where key_hash = ${sha256(key)} and revoked_at is null
    returning id, org_id, prefix`;
  return rows[0] ?? null;
}

const KNOWN_PROVIDERS = ["openai", "together", "fireworks", "gemini", "mock"];
/** "gpt-5-mini" → openai; "together/Qwen/Qwen3.5-9B" → together; "mock/frontier-sim" → mock. */
export function parseModel(model: string): { provider: string; model: string } {
  const i = model.indexOf("/");
  if (i > 0 && KNOWN_PROVIDERS.includes(model.slice(0, i))) return { provider: model.slice(0, i), model: model.slice(i + 1) };
  return { provider: "openai", model };
}

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "default";
}

export async function resolveTask(orgId: string, slug: string, frontier: { provider: string; model: string }): Promise<Task> {
  const sql = db();
  const found = await sql<Task[]>`select * from tasks where org_id = ${orgId} and slug = ${slug}`;
  if (found[0]) return found[0];
  const [created] = await sql<Task[]>`
    insert into tasks (org_id, slug, name, frontier_provider, frontier_model)
    values (${orgId}, ${slug}, ${slug}, ${frontier.provider}, ${frontier.model})
    on conflict (org_id, slug) do update set slug = excluded.slug
    returning *`;
  return created!;
}

function flattenContent(c: ChatBody["messages"][number]["content"]): string {
  return typeof c === "string" ? c : c.map((p) => p.text ?? "").join("");
}

type Target = { provider: InferenceProvider; providerName: string; model: string; modelVersion: ModelVersion | null };

async function ownedTarget(orgId: string, task: Task): Promise<Target | null> {
  if (!task.promoted_model_version_id) return null;
  const [mv] = await db()<ModelVersion[]>`select * from model_versions where id = ${task.promoted_model_version_id} and org_id = ${orgId}`;
  if (!mv?.serving_provider || !mv.serving_model) return null;
  return { provider: await getInferenceProvider(orgId, mv.serving_provider), providerName: mv.serving_provider, model: mv.serving_model, modelVersion: mv };
}

function costFor(t: Target, r: ChatResult): number | null {
  if (t.modelVersion) {
    const cm = t.modelVersion.cost_model;
    if (cm?.kind === "per_token") return tokenCost(cm, r.promptTokens, r.completionTokens);
    return null; // fixed-capacity hosting: accounted per hour on the savings dashboard
  }
  return tokenCost(priceFor(t.providerName, t.model), r.promptTokens, r.completionTokens);
}

export type GatewayResult =
  | { kind: "json"; body: unknown; headers: Record<string, string> }
  | { kind: "stream"; stream: ReadableStream<Uint8Array>; headers: Record<string, string> };

/**
 * OpenAI-compatible chat completions with capture + routing.
 * Every request becomes a trace (redacted), including the routing decision and any fallback.
 */
export async function handleChatCompletion(opts: {
  orgId: string; apiKeyPrefix: string; body: ChatBody; taskSlug: string | null; roll?: number;
}): Promise<GatewayResult> {
  const { orgId, body } = opts;
  const frontierReq = parseModel(body.model);
  const task = await resolveTask(orgId, slugify(opts.taskSlug ?? "default"), frontierReq);
  const messages = body.messages.map((m) => ({ role: m.role, content: flattenContent(m.content) }));
  const decision: RouteDecision = decideRoute(task, opts.roll ?? Math.random() * 100);

  const frontier: Target = {
    provider: await getInferenceProvider(orgId, frontierReq.provider),
    providerName: frontierReq.provider, model: frontierReq.model, modelVersion: null,
  };
  let target = frontier;
  if (decision.target === "owned") {
    const owned = await ownedTarget(orgId, task);
    if (owned) target = owned;
    else { decision.target = "frontier"; decision.reason = "promoted model has no serving endpoint"; }
  }

  const passthrough: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!["model", "messages", "stream", "stream_options", "temperature", "max_tokens", "response_format"].includes(k)) passthrough[k] = v;
  }
  const req = (t: Target): ChatRequest => ({
    model: t.model, messages, temperature: body.temperature,
    max_tokens: body.max_tokens ?? body.max_completion_tokens, response_format: body.response_format,
    extra: t.modelVersion ? {} : passthrough, // owned models get only standard params
  });

  const id = `chatcmpl-oyi-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const servedName = (t: Target) => (t.modelVersion ? `owned/${t.modelVersion.name}` : `${t.providerName}/${t.model}`);

  // Non-streaming, or fallback mode (we must see the whole output before deciding).
  const runBuffered = async () => {
    let used = target;
    let result: ChatResult;
    let status: "ok" | "validation_failed" | "fallback" = "ok";
    let fallbackFrom: Record<string, unknown> | undefined;
    try {
      result = await target.provider.chat(req(target));
    } catch (e) {
      if (target === frontier) throw e;
      // owned model errored → frontier, always (availability beats ownership)
      fallbackFrom = { model: servedName(target), error: String((e as Error).message).slice(0, 300) };
      used = frontier; status = "fallback";
      result = await frontier.provider.chat(req(frontier));
    }
    if (used !== frontier) {
      const v = validateOutput(result.content, task.output_schema);
      if (!v.ok) {
        if (decision.mode === "fallback") {
          fallbackFrom = { model: servedName(used), output: result.content.slice(0, 2000), error: v.error };
          await insertTrace({
            orgId, task, source: "gateway", messages, output: result.content, provider: used.providerName, model: used.model,
            modelVersionId: used.modelVersion?.id, promptTokens: result.promptTokens, completionTokens: result.completionTokens,
            latencyMs: result.latencyMs, costUsd: costFor(used, result), routing: { ...decision, role: "fallback_source" },
            status: "validation_failed", error: v.error, isSimulated: used.provider.simulated,
          });
          used = frontier; status = "fallback";
          result = await frontier.provider.chat(req(frontier));
        } else status = "validation_failed";
      }
    }
    const traceId = await insertTrace({
      orgId, task, source: "gateway", messages, output: result.content, provider: used.providerName, model: used.model,
      modelVersionId: used.modelVersion?.id, promptTokens: result.promptTokens, completionTokens: result.completionTokens,
      latencyMs: result.latencyMs, costUsd: costFor(used, result),
      routing: { ...decision, served: servedName(used), api_key: opts.apiKeyPrefix, tokens_estimated: result.tokensEstimated, ...(fallbackFrom ? { fallback_from: fallbackFrom } : {}) },
      status, isSimulated: used.provider.simulated,
    });
    return { result, used, traceId };
  };

  const headersFor = (traceId: string | null, used: Target) => ({
    ...(traceId ? { "x-oyi-trace-id": traceId } : {}),
    "x-oyi-task": task.slug,
    "x-oyi-routed-to": servedName(used),
    ...(used.provider.simulated ? { "x-oyi-simulated": "true" } : {}),
  });

  const enc = new TextEncoder();
  const sse = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`);
  const chunk = (model: string, delta: Record<string, unknown>, finish: string | null) =>
    ({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] });
  const usageOf = (r: ChatResult) => ({ prompt_tokens: r.promptTokens, completion_tokens: r.completionTokens, total_tokens: r.promptTokens + r.completionTokens });

  if (!body.stream || decision.mode === "fallback" && target !== frontier) {
    const { result, used, traceId } = await runBuffered();
    const model = servedName(used);
    if (!body.stream) {
      return {
        kind: "json",
        headers: headersFor(traceId, used),
        body: {
          id, object: "chat.completion", created, model,
          choices: [{ index: 0, message: { role: "assistant", content: result.content }, finish_reason: result.finishReason ?? "stop" }],
          usage: usageOf(result),
        },
      };
    }
    // fallback mode + stream: emit the validated buffered output as one SSE stream
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(sse(chunk(model, { role: "assistant", content: result.content }, null)));
        c.enqueue(sse(chunk(model, {}, result.finishReason ?? "stop")));
        if (body.stream_options?.include_usage) c.enqueue(sse({ id, object: "chat.completion.chunk", created, model, choices: [], usage: usageOf(result) }));
        c.enqueue(enc.encode("data: [DONE]\n\n"));
        c.close();
      },
    });
    return { kind: "stream", stream, headers: headersFor(traceId, used) };
  }

  // True streaming: pipe deltas through, log the trace when the stream ends.
  const model = servedName(target);
  const traceId = crypto.randomUUID();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const gen = target.provider.chatStream(req(target));
      let final: ChatResult | undefined;
      try {
        c.enqueue(sse(chunk(model, { role: "assistant", content: "" }, null)));
        for (;;) {
          const n = await gen.next();
          if (n.done) { final = n.value; break; }
          c.enqueue(sse(chunk(model, { content: n.value }, null)));
        }
        c.enqueue(sse(chunk(model, {}, final.finishReason ?? "stop")));
        if (body.stream_options?.include_usage) c.enqueue(sse({ id, object: "chat.completion.chunk", created, model, choices: [], usage: usageOf(final) }));
        c.enqueue(enc.encode("data: [DONE]\n\n"));
      } catch (e) {
        c.enqueue(sse({ error: { message: (e as Error).message.slice(0, 300), type: "upstream_error" } }));
      } finally {
        const v = final && target !== frontier ? validateOutput(final.content, task.output_schema) : { ok: true };
        await insertTrace({
          id: traceId, orgId, task, source: "gateway", messages, output: final?.content ?? null, provider: target.providerName, model: target.model,
          modelVersionId: target.modelVersion?.id, promptTokens: final?.promptTokens, completionTokens: final?.completionTokens,
          latencyMs: final?.latencyMs, costUsd: final ? costFor(target, final) : null,
          routing: { ...decision, served: model, api_key: opts.apiKeyPrefix, stream: true, tokens_estimated: final?.tokensEstimated },
          status: !final ? "error" : v.ok ? "ok" : "validation_failed", error: !final ? "stream failed" : v.ok ? null : (v as { error?: string }).error,
          isSimulated: target.provider.simulated,
        }).catch(() => {});
        c.close();
      }
    },
  });
  return { kind: "stream", stream, headers: headersFor(traceId, target) };
}
