import { describe, expect, it } from "vitest";
import { redactText, RedactionConfig } from "@/lib/redact";
import { decideRoute, validateOutput } from "@/lib/services/routing";
import { selectExamples, DEFAULT_FILTERS } from "@/lib/services/datasets";
import { inputHash } from "@/lib/services/traces";
import { encryptSecret, decryptSecret, generateApiKey, sha256, sign, unsign } from "@/lib/crypto";
import { generateSynthetic, OUTPUT_SCHEMA, goldToString } from "@/lib/synthetic/tickets";
import { parseModel } from "@/lib/services/gateway";
import { parseImport } from "@/lib/services/traces";
import { priceFor, tokenCost } from "@/lib/pricing";

describe("redaction", () => {
  const cfg = RedactionConfig.parse({});
  it("redacts emails and phone numbers by default, leaves amounts and order ids", () => {
    const out = redactText("Mail amira.haddad12@example.com or call +971 50 123 4567. Order ORD-123456 for $49.99 in 2026.", cfg);
    expect(out).toContain("[REDACTED_EMAIL]");
    expect(out).toContain("[REDACTED_PHONE]");
    expect(out).toContain("ORD-123456");
    expect(out).toContain("$49.99");
    expect(out).toContain("2026");
  });
  it("supports custom patterns and can be disabled", () => {
    const c = RedactionConfig.parse({ custom: [{ name: "employee_id", pattern: "EMP-\\d+" }] });
    expect(redactText("EMP-991 asked", c)).toBe("[REDACTED_EMPLOYEE_ID] asked");
    expect(redactText("a@b.co", RedactionConfig.parse({ enabled: false }))).toBe("a@b.co");
  });
});

describe("routing policy", () => {
  const base = { promoted_model_version_id: "mv", canary_percent: 20 };
  it("frontier when nothing is promoted", () => {
    expect(decideRoute({ ...base, promoted_model_version_id: null, routing_mode: "owned" }, 0).target).toBe("frontier");
  });
  it("owned / fallback / canary", () => {
    expect(decideRoute({ ...base, routing_mode: "owned" }, 99).target).toBe("owned");
    expect(decideRoute({ ...base, routing_mode: "fallback" }, 99).target).toBe("owned");
    expect(decideRoute({ ...base, routing_mode: "canary" }, 19.9).target).toBe("owned");
    expect(decideRoute({ ...base, routing_mode: "canary" }, 20).target).toBe("frontier");
  });
  it("validation catches invalid JSON and schema violations", () => {
    expect(validateOutput('{"category":', OUTPUT_SCHEMA as never).ok).toBe(false);
    expect(validateOutput('{"category":"x"}', OUTPUT_SCHEMA as never).ok).toBe(false);
    const { history } = generateSynthetic(1, 1, 0);
    expect(validateOutput(goldToString(history[0]!.gold), OUTPUT_SCHEMA as never).ok).toBe(true);
  });
});

describe("dataset selection", () => {
  const { history } = generateSynthetic(3, 50, 0);
  const traces = history.map((r, i) => ({
    id: `t${i}`, messages: r.messages, output: goldToString(r.gold), corrected_output: null as string | null, reference_output: null,
    feedback: null as string | null, input_hash: inputHash(r.messages), model_version_id: null as string | null, status: "ok",
  }));
  it("holds out eval items exactly and dedupes", () => {
    const evalItems = traces.slice(0, 10).map((t) => ({ input_hash: t.input_hash, messages: t.messages }));
    const dup = { ...traces[20]!, id: "dup" };
    const { examples, report } = selectExamples([...traces, dup], evalItems, OUTPUT_SCHEMA as never, DEFAULT_FILTERS);
    expect(report.excluded_eval_exact).toBe(10);
    expect(report.excluded_duplicate).toBe(1);
    expect(examples.some((e) => evalItems.some((x) => x.input_hash === e.input_hash))).toBe(false);
  });
  it("catches near-duplicate leakage", () => {
    const evalT = traces[0]!;
    const near = { ...traces[1]!, id: "near", messages: [evalT.messages[0]!, { role: "user" as const, content: evalT.messages[1]!.content + " thanks" }] };
    near.input_hash = inputHash(near.messages);
    const { report } = selectExamples([near], [{ input_hash: evalT.input_hash, messages: evalT.messages }], null, DEFAULT_FILTERS);
    expect(report.excluded_eval_near_dup).toBe(1);
  });
  it("uses corrections, drops bad-uncorrected, invalid and owned outputs", () => {
    const t = traces.slice(30, 34).map((x) => ({ ...x }));
    t[0]!.feedback = "bad"; t[0]!.corrected_output = goldToString(history[30]!.gold);
    t[1]!.feedback = "bad";
    t[2]!.output = "not json";
    t[3]!.model_version_id = "mv1";
    const { examples, report } = selectExamples(t, [], OUTPUT_SCHEMA as never, DEFAULT_FILTERS);
    expect(examples.length).toBe(1);
    expect(examples[0]!.from_correction).toBe(true);
    expect(report.excluded_bad_feedback).toBe(1);
    expect(report.excluded_invalid).toBe(1);
    expect(report.excluded_owned_output).toBe(1);
  });
});

describe("crypto + keys", () => {
  it("round-trips encrypted secrets and detects tampering", () => {
    const c = encryptSecret("sk-abc");
    expect(c).not.toContain("sk-abc");
    expect(decryptSecret(c)).toBe("sk-abc");
    expect(() => decryptSecret(c.slice(0, -2) + "AA")).toThrow();
  });
  it("API keys are oyi_test_ + 32 hex, stored as sha256", () => {
    const k = generateApiKey();
    expect(k.key).toMatch(/^oyi_test_[a-f0-9]{32}$/);
    expect(k.hash).toBe(sha256(k.key));
    expect(k.prefix.length).toBe(13);
  });
  it("signed cookies reject tampering", () => {
    expect(unsign(sign("user-1"))).toBe("user-1");
    expect(unsign(sign("user-1").replace("user-1", "user-2"))).toBeNull();
  });
});

describe("misc", () => {
  it("parses provider-prefixed models", () => {
    expect(parseModel("gpt-5-mini")).toEqual({ provider: "openai", model: "gpt-5-mini" });
    expect(parseModel("together/Qwen/Qwen3.5-9B")).toEqual({ provider: "together", model: "Qwen/Qwen3.5-9B" });
  });
  it("synthetic data is deterministic and has 1,500 history records", () => {
    const a = generateSynthetic(42), b = generateSynthetic(42);
    expect(a.history.length).toBe(1500);
    expect(a.production.length).toBe(120);
    expect(JSON.stringify(a.history[123])).toBe(JSON.stringify(b.history[123]));
    expect(a.history.filter((r) => r.pattern === "dispute").length).toBe(20);
  });
  it("imports JSONL and CSV", () => {
    expect(parseImport('{"input":"hi","output":"yo"}\n{"bad":1}', "jsonl").errors.length).toBe(1);
    const csv = 'input,output,expected\n"Hello, ""world""",ok,ok\n';
    const r = parseImport(csv, "csv");
    expect(r.rows[0]!.input).toBe('Hello, "world"');
  });
  it("costs come from token counts × price table", () => {
    expect(tokenCost(priceFor("together", "Qwen/Qwen3.5-9B"), 1_000_000, 1_000_000)).toBeCloseTo(0.42);
    expect(priceFor("openai", "unknown-model")).toBeNull();
  });
});
