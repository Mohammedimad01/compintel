import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { env } from "@/lib/env";
import { BASE_URLS, OpenAICompatibleProvider } from "./openai-compatible";
import { MockInferenceProvider, MockTrainingProvider } from "./mock";
import { TogetherTrainingProvider } from "./together";
import { FireworksTrainingProvider } from "./fireworks";
import { ProviderError, type InferenceProvider, type TrainingProvider } from "./types";

const keyProviderFor = (p: string) => (p === "together-dedicated" ? "together" : p);

/** Customer-provided key (encrypted at rest) wins over the platform key. */
export async function resolveKey(orgId: string, provider: string): Promise<string | undefined> {
  const kp = keyProviderFor(provider);
  const rows = await db()<{ encrypted_key: string }[]>`
    select encrypted_key from provider_credentials where org_id = ${orgId} and provider = ${kp} limit 1`;
  if (rows[0]) return decryptSecret(rows[0].encrypted_key);
  return env.providerKey(kp);
}

const mockInference = new MockInferenceProvider();
let mockTraining = new MockTrainingProvider();
export function setMockTraining(p: MockTrainingProvider) { mockTraining = p; }

export async function getInferenceProvider(orgId: string, provider: string): Promise<InferenceProvider> {
  if (provider === "mock") return mockInference;
  if (env.demoOffline) throw new ProviderError(`DEMO_OFFLINE=true: real provider "${provider}" disabled`, 503, provider);
  const base = BASE_URLS[provider];
  if (!base) throw new ProviderError(`unknown provider ${provider}`, 400, provider);
  const key = await resolveKey(orgId, provider);
  if (!key) throw new ProviderError(`no API key configured for ${provider}`, 401, provider);
  return new OpenAICompatibleProvider(provider, base, key);
}

export async function getTrainingProvider(orgId: string, provider: string): Promise<TrainingProvider> {
  if (provider === "mock") return mockTraining;
  if (env.demoOffline) throw new ProviderError(`DEMO_OFFLINE=true: real provider "${provider}" disabled`, 503, provider);
  const key = await resolveKey(orgId, provider);
  if (!key) throw new ProviderError(`no API key configured for ${provider}`, 401, provider);
  if (provider === "together") return new TogetherTrainingProvider(key);
  if (provider === "fireworks") return new FireworksTrainingProvider(key);
  throw new ProviderError(`unknown training provider ${provider}`, 400, provider);
}
