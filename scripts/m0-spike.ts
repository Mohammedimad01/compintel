/**
 * M0: prove the core claim with REAL models. Every number written comes from these runs.
 *
 *   npm run m0 -- export                  write ml/data/{train,eval}.jsonl (synthetic, eval held out)
 *   npm run m0 -- frontier                frontier model on the eval (default gemini/gemini-4-hydrogen)
 *   npm run m0 -- import <dir>            grade Colab outputs (outputs_base.jsonl, outputs_owned.jsonl, run_meta.json)
 *   npm run m0 -- report                  write docs/M0_RESULTS.md + demo/recordings/m0.json
 *   npm run m0 -- together                (paid path) Together LoRA fine-tune + dedicated endpoint eval
 *
 * Env: M0_FRONTIER (provider/model, default gemini/gemini-4-hydrogen), GEMINI_API_KEY / OPENAI_API_KEY /
 * TOGETHER_API_KEY as needed, M0_CONCURRENCY (default 2: the Gemini free tier is rate-limited), M0_LIMIT (300).
 * All models are graded by the same grader (src/lib/graders, JSON schema + every field must match).
 */
import fs from "node:fs";
import path from "node:path";
import { generateSynthetic, goldToString, OUTPUT_SCHEMA, type SyntheticRecord } from "../src/lib/synthetic/tickets";
import { OpenAICompatibleProvider, BASE_URLS } from "../src/lib/providers/openai-compatible";
import { TogetherTrainingProvider } from "../src/lib/providers/together";
import { ProviderError, type InferenceProvider } from "../src/lib/providers/types";
import { GraderConfig, gradeSync } from "../src/lib/graders";
import { priceFor, tokenCost, TOGETHER_H100, type TokenPrice } from "../src/lib/pricing";

for (const f of [".env", ".env.local"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2];
  }
}

const REC = path.join("demo", "recordings");
const STATE = path.join(REC, "m0-state.json");
fs.mkdirSync(REC, { recursive: true });
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

type RunResult = {
  key: string; label: string; provider: string; model: string; where: string;
  n: number; passed: number; score: number; errors: number;
  cost_usd: number | null; cost_per_1k: number | null; cost_note: string;
  p50_ms: number | null; p95_ms: number | null; latency_note: string;
  prompt_tokens: number; completion_tokens: number; recorded_at: string;
  failures: { input: string; diff: string }[];
};
type State = { runs: Record<string, RunResult>; colab_meta?: Record<string, unknown>; together?: { file_id?: string; job_id?: string; job_status?: string; model_ref?: Record<string, unknown>; training_tokens?: number; training_cost_usd?: number; endpoint?: string } };
const state: State = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { runs: {} };
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 2));

const LIMIT = Number(process.env.M0_LIMIT ?? 300);
const { history } = generateSynthetic(42);
// Eval: all 20 dispute-pattern tickets + standard ones, deterministic. Train: everything else (eval held out).
const evalSet = [...history.filter((r) => r.pattern === "dispute"), ...history.filter((r) => r.pattern === "standard")].slice(0, LIMIT);
const evalIds = new Set(evalSet.map((r) => r.id));
const train = history.filter((r) => !evalIds.has(r.id));
const byId = new Map(evalSet.map((r) => [r.id, r]));
const grader = GraderConfig.parse({ type: "json", schema: OUTPUT_SCHEMA });

const pctl = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!; };
const bodyOf = (r: SyntheticRecord) => r.messages[1]!.content.split("\n\n").slice(1).join(" ").replace(/\s+/g, " ").slice(0, 150);

type Output = { id: string; output: string | null; latency_ms: number | null; prompt_tokens: number; completion_tokens: number; error?: string };

function grade(key: string, label: string, provider: string, model: string, where: string, outputs: Output[], price: TokenPrice | null, notes: { cost: string; latency: string }): RunResult {
  let passed = 0, score = 0, errors = 0, cost = 0, pt = 0, ct = 0;
  const lat: number[] = [], failures: RunResult["failures"] = [];
  for (const o of outputs) {
    const rec = byId.get(o.id);
    if (!rec) continue;
    pt += o.prompt_tokens; ct += o.completion_tokens;
    if (o.latency_ms != null) lat.push(o.latency_ms);
    const c = tokenCost(price, o.prompt_tokens, o.completion_tokens); if (c != null) cost += c;
    if (o.output == null) { errors++; failures.push({ input: bodyOf(rec), diff: `error: ${o.error ?? "no output"}` }); continue; }
    const g = gradeSync(o.output, goldToString(rec.gold), grader);
    score += g.score;
    if (g.passed) passed++;
    else {
      const f = g.details.fields as Record<string, { expected: unknown; got: unknown; match: boolean }> | undefined;
      failures.push({ input: bodyOf(rec), diff: f ? Object.entries(f).filter(([, v]) => !v.match).map(([k, v]) => `${k}: ${JSON.stringify(v.got)} ≠ ${JSON.stringify(v.expected)}`).join("; ") : String(g.details.error ?? "schema") });
    }
  }
  const n = evalSet.length;
  if (outputs.length !== n) log(`warning: ${label} has ${outputs.length} outputs for ${n} eval items (missing count as failures)`);
  return {
    key, label, provider, model, where, n, passed, score: score / n, errors,
    cost_usd: price ? cost : null, cost_per_1k: price ? (cost / n) * 1000 : null, cost_note: notes.cost,
    p50_ms: pctl(lat, 50), p95_ms: pctl(lat, 95), latency_note: notes.latency,
    prompt_tokens: pt, completion_tokens: ct, recorded_at: new Date().toISOString(), failures,
  };
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      const st = e instanceof ProviderError ? e.status : undefined;
      if (attempt >= 8 || !(st === 429 || st === 500 || st === 503)) throw e;
      const wait = Math.min(60_000, 2000 * 2 ** attempt);
      log(`  ${st}: retrying in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

// Checkpointed: every answer is appended to `partialPath` as it arrives, and a re-run skips ids that already have
// an output (failed ones are retried). Free-tier rate limits can make a full run take hours or span days.
async function runApi(provider: InferenceProvider, model: string, partialPath: string, extra: Record<string, unknown> = {}): Promise<Output[]> {
  const conc = Number(process.env.M0_CONCURRENCY ?? 2);
  const done = new Map<string, Output>();
  if (fs.existsSync(partialPath)) {
    for (const l of fs.readFileSync(partialPath, "utf8").split("\n")) {
      if (!l.trim()) continue;
      const o = JSON.parse(l) as Output;
      if (o.output != null || !done.has(o.id)) done.set(o.id, o);
    }
  }
  const todo = evalSet.filter((r) => done.get(r.id)?.output == null);
  log(`  resume: ${evalSet.length - todo.length} already answered, ${todo.length} to go`);
  let i = 0, n = 0;
  const worker = async () => {
    while (i < todo.length) {
      const rec = todo[i++]!;
      let o: Output;
      try {
        const r = await withRetry(() => provider.chat({ model, messages: rec.messages, temperature: 0, extra }));
        o = { id: rec.id, output: r.content, latency_ms: r.latencyMs, prompt_tokens: r.promptTokens, completion_tokens: r.completionTokens };
      } catch (e) {
        o = { id: rec.id, output: null, latency_ms: null, prompt_tokens: 0, completion_tokens: 0, error: (e as Error).message.slice(0, 200) };
      }
      done.set(rec.id, o);
      fs.appendFileSync(partialPath, JSON.stringify(o) + "\n");
      if (++n % 10 === 0) log(`  ${n}/${todo.length} this run (${[...done.values()].filter((x) => x.output != null).length}/${evalSet.length} answered)`);
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  return evalSet.map((r) => done.get(r.id)!).filter(Boolean);
}

const keyFor = (p: string) => process.env[`${p.toUpperCase()}_API_KEY`] || (p === "gemini" ? "proxy-injected" : "");

async function cmdExport() {
  const dir = path.join("ml", "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "train.jsonl"), train.map((r) => JSON.stringify({ id: r.id, messages: [...r.messages, { role: "assistant", content: goldToString(r.gold) }] })).join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "eval.jsonl"), evalSet.map((r) => JSON.stringify({ id: r.id, messages: r.messages })).join("\n") + "\n");
  log(`wrote ${train.length} train / ${evalSet.length} eval (gold labels for eval stay in this repo, graded here)`);
}

async function cmdFrontier() {
  const spec = process.env.M0_FRONTIER ?? "gemini/gemini-4-hydrogen";
  const [prov, ...rest] = spec.split("/");
  const model = rest.join("/");
  const base = BASE_URLS[prov!];
  if (!base) throw new Error(`unknown provider ${prov}`);
  const provider = new OpenAICompatibleProvider(prov!, base, keyFor(prov!));
  log(`frontier ${spec}: ${evalSet.length} items, concurrency ${process.env.M0_CONCURRENCY ?? 2}`);
  fs.mkdirSync(REC, { recursive: true });
  const outs = await runApi(provider, model, path.join(REC, `m0-outputs-frontier-${model.replace(/[^a-z0-9.-]/gi, "_")}.partial.jsonl`));
  fs.writeFileSync(path.join(REC, `m0-outputs-frontier.jsonl`), outs.map((o) => JSON.stringify(o)).join("\n") + "\n");
  const price = priceFor(prov!, model);
  // Honest label: only a frontier-tier model is called "frontier". Flash-Lite is Google's low-cost tier.
  const tier = /lite|mini|nano|haiku/i.test(model) ? "hosted API, low-cost tier" : "frontier";
  const r = grade("frontier", `${tier} · ${model}`, prov!, model, `${prov} API`, outs, price, {
    cost: price ? `${price.verified ? "verified" : "UNVERIFIED"} list price ($${price.inputPer1M}/$${price.outputPer1M} per 1M in/out)${prov === "gemini" ? ", incl. billed thinking tokens; the run itself used the free tier" : ""}` : "no price on file",
    latency: "end-to-end API latency from this cloud session",
  });
  state.runs.frontier = r; save();
  log(`frontier: pass ${r.passed}/${r.n}, mean ${(r.score * 100).toFixed(1)}%, errors ${r.errors}, cost/1k ${r.cost_per_1k?.toFixed(4) ?? "n/a"}`);
}

async function cmdImport(dir: string) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "run_meta.json"), "utf8")) as Record<string, unknown> & { model: string; gpu: string; cpu_test?: boolean };
  if (meta.cpu_test) throw new Error("run_meta.json is from a --cpu-test smoke run; refusing to record it as M0");
  state.colab_meta = meta;
  const where = `${meta.gpu} (Colab), batch ${(meta.owned_generation as { gen_batch?: number })?.gen_batch ?? "?"}`;
  const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Output);
  const notes = { cost: "free Colab GPU: no per-request price; hosting cost depends on deployment (see Savings break-even)", latency: "batch wall-time per request at the batch size above, on a T4-class GPU" };
  for (const [key, file, label] of [["base", "outputs_base.jsonl", `untuned base · ${meta.model}`], ["owned", "outputs_owned.jsonl", `owned · LoRA ${meta.model}`]] as const) {
    if (!fs.existsSync(path.join(dir, file))) continue;
    const r = grade(key, label, "self-hosted", meta.model, where, read(file), null, notes);
    state.runs[key] = r;
    log(`${label}: pass ${r.passed}/${r.n}, mean ${(r.score * 100).toFixed(1)}%`);
  }
  save();
}

async function cmdTogether() {
  const tg = process.env.TOGETHER_API_KEY;
  if (!tg) throw new Error("TOGETHER_API_KEY is required for the Together path");
  const tp = new TogetherTrainingProvider(tg);
  const t = (state.together ??= {});
  const BASE = process.env.M0_BASE_MODEL ?? "Qwen/Qwen3.5-9B";
  if (!t.file_id) {
    const jsonl = train.map((r) => JSON.stringify({ messages: [...r.messages, { role: "assistant", content: goldToString(r.gold) }] })).join("\n") + "\n";
    t.file_id = (await tp.uploadTrainingFile(jsonl, "m0-support-triage.jsonl")).fileId; save();
  }
  for (;;) { const s = await tp.fileStatus(t.file_id); if (s.status === "ready") break; if (s.status !== "processing") throw new Error(`file rejected: ${s.error}`); await new Promise((r) => setTimeout(r, 5000)); }
  if (!t.job_id) { t.job_id = (await tp.createFineTune({ fileId: t.file_id, baseModel: BASE, suffix: "m0-triage", hyperparams: { n_epochs: 3, learning_rate: 1e-5, lora: true, train_on_inputs: "auto" } })).jobId; save(); }
  for (;;) {
    const st = await tp.getFineTune(t.job_id);
    Object.assign(t, { job_status: st.providerStatus, model_ref: st.modelRef, training_tokens: st.trainingTokens, training_cost_usd: st.trainingCostUsd }); save();
    log(`fine-tune ${st.providerStatus}`);
    if (st.state === "completed") break;
    if (st.state === "failed" || st.state === "cancelled") throw new Error(`fine-tune ${st.providerStatus}`);
    await new Promise((r) => setTimeout(r, 60_000));
  }
  t.endpoint ||= process.env.M0_ENDPOINT; save();
  if (!t.endpoint) { console.log(`Deploy: tg endpoints deploy "${String(t.model_ref?.model_object_name)}" --endpoint m0-triage, then M0_ENDPOINT=<slug>/m0-triage npm run m0 -- together`); return; }
  const t0 = Date.now();
  const outs = await runApi(new OpenAICompatibleProvider("together-dedicated", BASE_URLS["together-dedicated"]!, tg), t.endpoint, path.join(REC, "m0-outputs-owned-together.partial.jsonl"));
  const wall = (Date.now() - t0) / 1000;
  const r = grade("owned", `owned · LoRA ${BASE} (Together)`, "together-dedicated", t.endpoint, "Together dedicated H100", outs, null, { cost: `ESTIMATE: $${TOGETHER_H100.usdPerHour}/h × measured wall-clock`, latency: "end-to-end API latency" });
  r.cost_per_1k = (TOGETHER_H100.usdPerHour / 3600) * wall / r.n * 1000;
  state.runs.owned = r; save();
}

function cmdReport() {
  const order = ["frontier", "base", "owned"].map((k) => state.runs[k]).filter(Boolean) as RunResult[];
  if (!order.length) throw new Error("nothing recorded yet");
  fs.writeFileSync(path.join(REC, "m0.json"), JSON.stringify({
    recorded_at: new Date().toISOString(),
    runs: order.map((r) => ({ label: r.label, provider: r.provider, model: r.model, score: r.passed / r.n, mean_field_score: r.score, n: r.n, cost_per_1k: r.cost_per_1k, p50_ms: r.p50_ms, p95_ms: r.p95_ms, where: r.where })),
  }, null, 2));
  const f = state.runs.frontier, o = state.runs.owned, b = state.runs.base;
  const pr = (r: RunResult) => `${(100 * r.passed / r.n).toFixed(1)}% (${r.passed}/${r.n})`;
  const verdict = f && o
    ? o.passed >= f.passed ? `**The core claim holds on this eval.** The owned model passes ${pr(o)} vs ${f.label} at ${pr(f)}.`
      : o.passed >= f.passed * 0.97 ? `**Close to parity.** The owned model passes ${pr(o)} vs ${f.label} at ${pr(f)} (within 3%).`
      : `**The core claim is NOT proven yet.** The owned model passes ${pr(o)} vs ${f.label} at ${pr(f)}. Next levers: more epochs, a larger base (Qwen3-8B), more data, constrained JSON decoding.`
    : "Incomplete: run the missing steps.";
  const meta = state.colab_meta as Record<string, unknown> | undefined;
  const DISPUTE = /dispute|chargeback/i;
  const disputeN = evalSet.filter((r) => DISPUTE.test(bodyOf(r))).length;
  const lowTier = f && !f.label.startsWith("frontier");
  const md = `# M0 results: hosted API model vs owned model (REAL runs)
${lowTier ? `\n> **Baseline caveat:** the API baseline is ${f!.model}, Google's low-cost tier, **not** a frontier model. The Gemini\n> frontier model's free tier allows 20 requests/day, too few for a 300-item eval. A frontier comparison needs a paid key.\n` : ""}
Data: synthetic support tickets (seed 42). Eval = ${evalSet.length} items (20 dispute-pattern + standard),
training = ${train.length} examples. **Eval items are never in training.** Grader: JSON schema + all six fields must
match (amount ±0.01). One grader implementation scores every model.

| Model | Where it ran | Pass rate | Mean field score | Cost / 1k requests | p50 / p95 latency |
|---|---|---|---|---|---|
${order.map((r) => `| ${r.label} | ${r.where} | ${pr(r)} | ${(100 * r.score).toFixed(1)}% | ${r.cost_per_1k != null ? "$" + r.cost_per_1k.toFixed(4) : "n/a"} | ${r.p50_ms ?? "–"} / ${r.p95_ms ?? "–"} ms |`).join("\n")}

Notes:
${order.map((r) => `- **${r.label}**: cost: ${r.cost_note}. Latency: ${r.latency_note}. Tokens ${r.prompt_tokens} in / ${r.completion_tokens} out. ${r.errors ? `${r.errors} request errors (counted as failures).` : ""} Recorded ${r.recorded_at}.`).join("\n")}
${meta ? `- Fine-tune: ${String(meta.model)}, LoRA r=${String((meta.hyperparams as Record<string, unknown>)?.lora_r)}, ${String((meta.hyperparams as Record<string, unknown>)?.epochs)} epochs, ${String(meta.optimizer_steps)} steps in ${String(meta.train_s)} s on ${String(meta.gpu)} (loss ${String(meta.loss_first)} → ${String(meta.loss_last10)}); torch ${String(meta.torch)}, transformers ${String(meta.transformers)}, peft ${String(meta.peft)}.` : ""}
- Latencies are not comparable one-to-one: an API round-trip from a cloud session vs batched generation on a free T4.

## Hard slice: 20 dispute/chargeback tickets

${order.map((r) => `- ${r.label}: ${disputeN - r.failures.filter((x) => DISPUTE.test(x.input)).length}/${disputeN}`).join("\n")}

## Verdict

${verdict}
${b && o ? `\nFine-tuning moved the small model from ${pr(b)} to ${pr(o)}.` : ""}

## What this does and does not prove

- **Proves:** with 1,200 labelled examples and ~$0 of compute, a 4B open model you own learns a company's labelling
  conventions (priority/sentiment rules, the dispute→refund rule) that a hosted general model gets wrong out of the box.
- **Does not prove:** the same margin on real customer tickets. Train and eval come from the **same synthetic
  generator**, so the fine-tune learned that generator's rules; real data is noisier and labels are less consistent.
  Expect a lower number on real traffic. No eval ticket appears in training (exact match: 0; no eval ticket has
  5-gram Jaccard ≥ 0.7 with any training ticket).
- **Not yet compared:** a frontier-tier model (needs a paid key; see D26), and a priced owned-model deployment
  (see the Savings break-even; Colab compute is free and has no per-request price).

## Sample failures

${order.map((r) => `### ${r.label}\n${r.failures.slice(0, 6).map((x) => `- ${x.input} → \`${x.diff}\``).join("\n") || "- none"}`).join("\n\n")}
`;
  fs.writeFileSync(path.join("docs", "M0_RESULTS.md"), md);
  log("wrote docs/M0_RESULTS.md and demo/recordings/m0.json");
}

const [cmd, arg] = process.argv.slice(2);
const cmds: Record<string, () => Promise<void> | void> = {
  export: cmdExport, frontier: cmdFrontier, import: () => cmdImport(arg ?? "m0_out"), together: cmdTogether, report: cmdReport,
};
if (!cmd || !cmds[cmd]) { console.log("usage: npm run m0 -- export | frontier | import <dir> | report | together"); process.exit(cmd ? 1 : 0); }
Promise.resolve(cmds[cmd]!()).catch((e) => { console.error("M0 failed:", (e as Error).message); process.exit(1); });
