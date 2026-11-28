import { NotImplementedError, type TrainingProvider } from "./types";

/**
 * Second training adapter, deliberately a stub: it proves the TrainingProvider seam is real.
 * Fireworks inference already works through OpenAICompatibleProvider ("fireworks").
 * To implement: https://docs.fireworks.ai (supervised fine-tuning jobs + LoRA deployment).
 */
export class FireworksTrainingProvider implements TrainingProvider {
  readonly name = "fireworks";
  readonly simulated = false;
  constructor(private apiKey: string) { void this.apiKey; }
  private nope(): never { throw new NotImplementedError("Fireworks fine-tuning adapter is not implemented yet (see docs/SCALE_PLAN.md)"); }
  async uploadTrainingFile(): Promise<{ fileId: string }> { this.nope(); }
  async fileStatus(): Promise<never> { this.nope(); }
  async createFineTune(): Promise<{ jobId: string }> { this.nope(); }
  async getFineTune(): Promise<never> { this.nope(); }
  async cancel(): Promise<void> { this.nope(); }
  async downloadWeights(): Promise<never> { this.nope(); }
}
