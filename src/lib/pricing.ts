/**
 * Model price table. Costs shown in the product are ALWAYS real token counts × these prices.
 * `verified` records whether the price was read from the official page on `checked` (see DECISIONS.md).
 * Unknown models → cost null ("price unknown"), never a guess.
 */
export type TokenPrice = {
  kind: "per_token";
  inputPer1M: number;
  outputPer1M: number;
  source: string;
  verified: boolean;
  checked: string;
};
export type HourlyPrice = {
  kind: "per_hour";
  usdPerHour: number;
  replicas: number;
  hardware: string;
  source: string;
  verified: boolean;
  checked: string;
};
export type CostModel = TokenPrice | HourlyPrice;

const OPENAI = "https://platform.openai.com/docs/pricing";
const TOGETHER = "https://www.together.ai/pricing";
const GEMINI = "https://ai.google.dev/gemini-api/docs/pricing";

export const PRICES: Record<string, TokenPrice> = {
  // Frontier (OpenAI). UNVERIFIED from this environment, confirm before quoting externally.
  "openai/gpt-5": { kind: "per_token", inputPer1M: 1.25, outputPer1M: 10, source: OPENAI, verified: false, checked: "2026-11-28" },
  "openai/gpt-5-mini": { kind: "per_token", inputPer1M: 0.25, outputPer1M: 2, source: OPENAI, verified: false, checked: "2026-11-28" },
  "openai/gpt-4.1-mini": { kind: "per_token", inputPer1M: 0.4, outputPer1M: 1.6, source: OPENAI, verified: false, checked: "2026-11-28" },
  // Gemini paid-tier standard prices (verified 2026-11-28). The free tier costs $0 but is rate-limited and
  // may be used by Google to improve products; we cost runs at the paid price a business would pay.
  "gemini/gemini-4-hydrogen": { kind: "per_token", inputPer1M: 1.5, outputPer1M: 7.5, source: GEMINI, verified: true, checked: "2026-11-28" },
  "gemini/gemini-3.1-flash-lite": { kind: "per_token", inputPer1M: 0.25, outputPer1M: 1.5, source: GEMINI, verified: true, checked: "2026-11-28" },
  // Together serverless (verified 2026-11-28)
  "together/Qwen/Qwen3.5-9B": { kind: "per_token", inputPer1M: 0.17, outputPer1M: 0.25, source: TOGETHER, verified: true, checked: "2026-11-28" },
  "together/openai/gpt-oss-120b": { kind: "per_token", inputPer1M: 0.15, outputPer1M: 0.6, source: TOGETHER, verified: true, checked: "2026-11-28" },
};

/** Dedicated endpoint for fine-tuned models on Together (verified, docs/dedicated-endpoints/pricing). */
export const TOGETHER_H100: HourlyPrice = {
  kind: "per_hour", usdPerHour: 5.49, replicas: 1, hardware: "1xnvidia-h100-80gb",
  source: "https://docs.together.ai/docs/dedicated-endpoints/pricing.md", verified: true, checked: "2026-11-28",
};

/** Simulated (mock) models borrow the price of the model they stand in for, and are labelled SIMULATED. */
const MOCK_PRICE_ALIAS: Record<string, string> = {
  "mock/frontier-sim": "openai/gpt-5-mini",
  "mock/base-small-sim": "together/Qwen/Qwen3.5-9B",
  "mock/broken-json-sim": "together/Qwen/Qwen3.5-9B",
};

export function priceFor(provider: string, model: string): TokenPrice | null {
  const key = `${provider}/${model}`;
  return PRICES[key] ?? PRICES[MOCK_PRICE_ALIAS[key] ?? ""] ?? null;
}

export function tokenCost(p: TokenPrice | null, promptTokens: number, completionTokens: number): number | null {
  if (!p) return null;
  return (promptTokens * p.inputPer1M + completionTokens * p.outputPer1M) / 1_000_000;
}

export const HOURS_PER_MONTH = 730;

export function monthlyFixedCost(c: HourlyPrice) {
  return c.usdPerHour * c.replicas * HOURS_PER_MONTH;
}
