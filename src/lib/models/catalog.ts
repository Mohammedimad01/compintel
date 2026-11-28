/** Base models offered for fine-tuning. Source: docs.together.ai/docs/fine-tuning/supported-models (2026-11-28). */
export type BaseModel = {
  id: string;
  provider: "together" | "fireworks" | "mock";
  label: string;
  license: string;
  licenseUrl: string;
  licenseVerified: boolean;
  loraDefaultRank: number;
  finetunePer1MTokens: number | null;
  serverlessBase: boolean;
};

export const BASE_MODELS: BaseModel[] = [
  { id: "Qwen/Qwen3.5-4B", provider: "together", label: "Qwen3.5 4B", license: "Apache-2.0 (confirm on model card)", licenseUrl: "https://huggingface.co/Qwen/Qwen3.5-4B", licenseVerified: false, loraDefaultRank: 64, finetunePer1MTokens: 0.34, serverlessBase: false },
  { id: "Qwen/Qwen3.5-9B", provider: "together", label: "Qwen3.5 9B", license: "Apache-2.0 (confirm on model card)", licenseUrl: "https://huggingface.co/Qwen/Qwen3.5-9B", licenseVerified: false, loraDefaultRank: 64, finetunePer1MTokens: 0.34, serverlessBase: true },
  { id: "meta-llama/Meta-Llama-3.1-8B-Instruct-Reference", provider: "together", label: "Llama 3.1 8B Instruct", license: "Llama 3.1 Community License", licenseUrl: "https://www.llama.com/llama3_1/license/", licenseVerified: false, loraDefaultRank: 64, finetunePer1MTokens: 0.34, serverlessBase: false },
  { id: "openai/gpt-oss-20b", provider: "together", label: "gpt-oss 20B", license: "Apache-2.0 (confirm on model card)", licenseUrl: "https://huggingface.co/openai/gpt-oss-20b", licenseVerified: false, loraDefaultRank: 64, finetunePer1MTokens: 0.4, serverlessBase: false },
  // Offline simulation (no network). Produces a real nearest-neighbour model over the dataset; labelled SIMULATED.
  { id: "mock/knn-small", provider: "mock", label: "Simulated small model (offline)", license: "n/a (simulation)", licenseUrl: "", licenseVerified: true, loraDefaultRank: 0, finetunePer1MTokens: 0.34, serverlessBase: false },
  { id: "mock/knn-small-v2", provider: "mock", label: "Simulated newer base (offline)", license: "n/a (simulation)", licenseUrl: "", licenseVerified: true, loraDefaultRank: 0, finetunePer1MTokens: 0.34, serverlessBase: false },
];

export function findBaseModel(id: string) {
  return BASE_MODELS.find((m) => m.id === id);
}
