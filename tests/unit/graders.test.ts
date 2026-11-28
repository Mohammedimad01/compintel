import { describe, expect, it } from "vitest";
import { gradeSync, gradeLlmJudge, GraderConfig } from "@/lib/graders";
import { MockInferenceProvider } from "@/lib/providers/mock";
import { OUTPUT_SCHEMA } from "@/lib/synthetic/tickets";

const gold = JSON.stringify({ category: "refund", priority: "high", sentiment: "negative", product: null, order_id: "ORD-123456", amount: 49.99 });

describe("graders", () => {
  it("exact match with trim and case options", () => {
    expect(gradeSync(" Yes ", "yes", GraderConfig.parse({ type: "exact", caseInsensitive: true })).passed).toBe(true);
    expect(gradeSync("Yes", "yes", GraderConfig.parse({ type: "exact" })).passed).toBe(false);
  });

  it("json: schema validity + field-level match, fenced output, numeric tolerance", () => {
    const cfg = GraderConfig.parse({ type: "json", schema: OUTPUT_SCHEMA });
    const out = "```json\n" + JSON.stringify({ category: "refund", priority: "high", sentiment: "negative", product: null, order_id: "ORD-123456", amount: 49.995 }) + "\n```";
    const r = gradeSync(out, gold, cfg);
    expect(r.passed).toBe(true);
    expect(r.score).toBe(1);
    const wrong = gradeSync(JSON.stringify({ ...JSON.parse(gold), priority: "low" }), gold, cfg);
    expect(wrong.passed).toBe(false);
    expect(wrong.score).toBeCloseTo(5 / 6);
    expect((wrong.details.fields as Record<string, { match: boolean }>).priority!.match).toBe(false);
  });

  it("json: invalid JSON and schema violations score 0", () => {
    const cfg = GraderConfig.parse({ type: "json", schema: OUTPUT_SCHEMA });
    expect(gradeSync("not json", gold, cfg).score).toBe(0);
    expect(gradeSync(JSON.stringify({ ...JSON.parse(gold), category: "nope" }), gold, cfg).score).toBe(0);
  });

  it("json: subset of fields + partial pass threshold", () => {
    const cfg = GraderConfig.parse({ type: "json", fields: ["category", "priority"], passThreshold: 0.5 });
    expect(gradeSync(JSON.stringify({ category: "refund", priority: "low" }), gold, cfg).passed).toBe(true);
  });

  it("regex", () => {
    expect(gradeSync("ticket ORD-000001", "", GraderConfig.parse({ type: "regex", pattern: "ORD-\\d{6}" })).passed).toBe(true);
  });

  it("numeric tolerance (absolute, relative, json field)", () => {
    expect(gradeSync("42.4", "42", GraderConfig.parse({ type: "numeric", tolerance: 0.5 })).passed).toBe(true);
    expect(gradeSync("110", "100", GraderConfig.parse({ type: "numeric", tolerance: 0.05, relative: true })).passed).toBe(false);
    expect(gradeSync(gold, gold, GraderConfig.parse({ type: "numeric", field: "amount" })).passed).toBe(true);
  });

  it("llm judge stores its prompt and uses the rubric", async () => {
    const cfg = GraderConfig.parse({ type: "llm_judge", rubric: "Correct category and priority.", judgeProvider: "mock", judgeModel: "judge-sim" });
    if (cfg.type !== "llm_judge") throw new Error();
    const r = await gradeLlmJudge(gold, gold, "ticket text", cfg, new MockInferenceProvider());
    expect(r.passed).toBe(true);
    expect(r.judgePrompt).toContain("Correct category and priority.");
    expect(r.details.judge_simulated).toBe(true);
  });
});
