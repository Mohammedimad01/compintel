/**
 * M0: prove the core claim end-to-end with REAL providers, before any product is trusted.
 *
 *   1. frontier model on a 300-item eval (synthetic support tickets, gold labels)
 *   2. untuned small open model (Together serverless) on the same eval
 *   3. LoRA SFT of a small open model on Together (data = remaining 1,200 tickets, eval held out)
 *   4. serve it (Together dedicated endpoint, see DECISIONS D3) and measure it on the same eval
 *
 * Resumable: progress is kept in demo/recordings/m0-state.json, so re-run `npm run m0` until done.
 * Env: OPENAI_API_KEY, TOGETHER_API_KEY. Optional: M0_FRONTIER_MODEL (default gpt-5-mini),
 * M0_BASE_MODEL (default Qwen/Qwen3.5-9B), M0_ENDPOINT (dedicated endpoint string, after deploy),
 * M0_EPOCHS (default 3), M0_LIMIT (eval size, default 300).
 * Writes demo/recordings/m0.json (shown in the app, also offline) and docs/M0_RESULTS.md.
 * Every number written comes from these runs.
 */
import fs from "node:fs";
import path from "node:path";
import { generateSynthetic, goldToString, OUTPUT_SCHEMA } from "../src/lib/synthetic/tickets";
import { OpenAICompatibleProvider, BASE_URLS } from "../src/lib/providers/openai-compatible";
import { TogetherTrainingProvider } from "../src/lib/providers/together";
import { GraderConfig, gradeSync } from "../src/lib/graders";
import { priceFor, tokenCost, TOGETHER_H100, type TokenPrice } from "../src/lib/pricing";
import type { InferenceProvider } from "../src/lib/providers/types";

for (const f of [".env", ".env.local"]) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2];
  }
}

const DIR = path.join("demo", "recordings");
const STATE = path.join(DIR, "m0-state.json");
fs.mkdirSync(DIR, { recursive: true });

type RunResult = { label: string; provider: string; model: string; n: number; passed: number; score: number; cost_usd: number | null; cost_per_1k: number | null; p50_ms: number | null; p95_ms: number | null; wall_s: number; tokens_estimated: boolean; price_verified: boolean | null; failures: { input: string; diff: string }[] };
type State = { started_at: string; runs: Record<string, RunResult>; file_id?: string; job_id?: string; job_status?: string; model_ref?: Record<string, unknown>; training_tokens?: number; training_cost_usd?: number; endpoint?: string };

const state: State = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { started_at: new Date().toISOString(), runs: {} };
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

const FRONTIER = process.env.M0_FRONTIER_MODEL ?? "gpt-5-mini";
const BASE = process.env.M0_BASE_MODEL ?? "Qwen/Qwen3.5-9B";
const LIMIT = Number(process.env.M0_LIMIT ?? 300);
const EPOCHS = Number(process.env.M0_EPOCHS ?? 3);

const { history } = generateSynthetic(42);
// Eval: the 20 dispute-pattern tickets + the first standard ones, deterministic. Train: everything else.
const evalSet = [...history.filter((r) => r.pattern === "dispute"), ...history.filter((r) => r.pattern === "standard")].slice(0, LIMIT);
const evalIds = new Set(evalSet.map((r) => r.id));
const train = history.filter((r) => !evalIds.has(r.id));
const grader = GraderConfig.parse({ type: "json", schema: OUTPUT_SCHEMA });

const pctl = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!; };

async function evaluate(key: string, label: string, provider: InferenceProvider, providerName: string, model: string, price: TokenPrice | null) {
  if (state.runs[key]) { log(`skip ${label} (recorded)`); return; }
  log(`eval ${label}: ${evalSet.length} items`);
  const lat: number[] = []; let passed = 0, scoreSum = 0, cost = 0, costKnown = price != null, estimated = false;
  const failures: RunResult["failures"] = [];
  const t0 = Date.now(); let i = 0;
  const worker = async () => {
    while (i < evalSet.length) {
      const rec = evalSet[i++]!;
      try {
        const r = await provider.chat({ model, messages: rec.messages, temperature: 0, max_tokens: 300 });
        lat.push(r.latencyMs); estimated ||= r.tokensEstimated;
        const c = tokenCost(price, r.promptTokens, r.completionTokens); if (c != null) cost += c;
        const g = gradeSync(r.content, goldToString(rec.gold), grader);
        scoreSum += g.score; if (g.passed) passed++;
        else if (failures.length < 15) failures.push({ input: rec.messages[1]!.content.split("\n\n").slice(1).join(" ").slice(0, 160), diff: JSON.stringify(g.details.fields ?? g.details.error).slice(0, 300) });
      } catch (e) {
        failures.push({ input: rec.id, diff: `error: ${(e as Error).message.slice(0, 200)}` });
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const n = evalSet.length;
  state.runs[key] = {
    label, provider: providerName, model, n, passed, score: scoreSum / n,
    cost_usd: costKnown ? cost : null, cost_per_1k: costKnown ? (cost / n) * 1000 : null,
    p50_ms: pctl(lat, 50), p95_ms: pctl(lat, 95), wall_s: (Date.now() - t0) / 1000, tokens_estimated: estimated,
    price_verified: price?.verified ?? null, failures,
  };
  save();
  log(`${label}: pass ${passed}/${n}, mean score ${(scoreSum / n).toFixed(3)}, cost/1k ${costKnown ? ((cost / n) * 1000).toFixed(4) : "n/a"}`);
}

async function main() {
  const oaKey = process.env.OPENAI_API_KEY, tgKey = process.env.TOGETHER_API_KEY;
  if (!oaKey || !tgKey) {
    console.error("M0 needs OPENAI_API_KEY and TOGETHER_API_KEY (in .env or the environment). Nothing was run.");
    process.exit(2);
  }
  const openai = new OpenAICompatibleProvider("openai", BASE_URLS.openai!, oaKey);
  const together = new OpenAICompatibleProvider("together", BASE_URLS.together!, tgKey);
  const tp = new TogetherTrainingProvider(tgKey);

  // 1 + 2: baselines
  await evaluate("frontier", `frontier · ${FRONTIER}`, openai, "openai", FRONTIER, priceFor("openai", FRONTIER));
  await evaluate("base", `untuned base · ${BASE}`, together, "together", BASE, priceFor("together", BASE));

  // 3: fine-tune
  if (!state.file_id) {
    const jsonl = train.map((r) => JSON.stringify({ messages: [...r.messages, { role: "assistant", content: goldToString(r.gold) }] })).join("\n") + "\n";
    log(`uploading ${train.length} training examples (eval items held out: ${evalIds.size})`);
    state.file_id = (await tp.uploadTrainingFile(jsonl, "m0-support-triage.jsonl")).fileId; save();
  }
  for (;;) {
    const fs_ = await tp.fileStatus(state.file_id);
    if (fs_.status === "ready") break;
    if (fs_.status !== "processing") throw new Error(`training file rejected: ${fs_.error ?? fs_.status}`);
    log("file processing…"); await new Promise((r) => setTimeout(r, 5000));
  }
  if (!state.job_id) {
    state.job_id = (await tp.createFineTune({ fileId: state.file_id, baseModel: BASE, suffix: "m0-triage", hyperparams: { n_epochs: EPOCHS, learning_rate: 1e-5, lora: true, train_on_inputs: "auto", n_checkpoints: 1 } })).jobId;
    save(); log(`fine-tune started: ${state.job_id}`);
  }
  if (state.job_status !== "completed") {
    for (;;) {
      const st = await tp.getFineTune(state.job_id);
      state.job_status = st.providerStatus; state.model_ref = st.modelRef; state.training_tokens = st.trainingTokens; state.training_cost_usd = st.trainingCostUsd; save();
      log(`fine-tune ${st.providerStatus}`);
      if (st.state === "completed") break;
      if (st.state === "failed" || st.state === "cancelled") throw new Error(`fine-tune ${st.providerStatus}: ${st.error ?? ""}`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }

  // 4: serve + measure
  state.endpoint ||= process.env.M0_ENDPOINT; save();
  if (!state.endpoint) {
    const name = (state.model_ref?.model_object_name as string) ?? "<model_object_name>";
    console.log(`\nFine-tune complete. Deploy it to a dedicated endpoint (billed $${TOGETHER_H100.usdPerHour}/h per H100 replica while running):\n\n  tg endpoints deploy "${name}" --endpoint m0-triage\n  tg endpoints get <ENDPOINT_ID>   # wait for DEPLOYMENT_STATE_READY\n\nThen re-run:  M0_ENDPOINT=<project-slug>/m0-triage npm run m0\nRemember to delete the endpoint afterwards:  tg endpoints rm <ENDPOINT_ID> --force\n`);
    report(); return;
  }
  const dedicated = new OpenAICompatibleProvider("together-dedicated", BASE_URLS["together-dedicated"]!, tgKey);
  await evaluate("owned", `owned · LoRA ${BASE}`, dedicated, "together-dedicated", state.endpoint, null);
  report();
}

function report() {
  const f = state.runs.frontier, b = state.runs.base, o = state.runs.owned;
  // Dedicated endpoints bill per hour: cost/1k at the throughput we actually measured (ESTIMATE, labelled).
  if (o) o.cost_per_1k = (TOGETHER_H100.usdPerHour / 3600) * o.wall_s / o.n * 1000;
  const runs = [f, b, o].filter(Boolean) as RunResult[];
  fs.writeFileSync(path.join(DIR, "m0.json"), JSON.stringify({
    recorded_at: new Date().toISOString(),
    runs: runs.map((r) => ({ label: r.label, provider: r.provider, model: r.model, score: r.passed / r.n, mean_field_score: r.score, n: r.n, cost_per_1k: r.cost_per_1k, p50_ms: r.p50_ms, p95_ms: r.p95_ms })),
  }, null, 2));
  const row = (r: RunResult, note = "") => `| ${r.label} | ${(100 * r.passed / r.n).toFixed(1)}% (${r.passed}/${r.n}) | ${(100 * r.score).toFixed(1)}% | ${r.cost_per_1k != null ? "$" + r.cost_per_1k.toFixed(4) : "n/a"}${note} | ${r.p50_ms} / ${r.p95_ms} ms |`;
  const md = `# M0 results: frontier vs owned model (REAL runs)

Recorded ${new Date().toISOString()} by \`npm run m0\`. Data: synthetic support tickets (seed 42), eval = ${evalSet.length} items
(20 dispute-pattern + standard), training = ${train.length} examples, eval held out. Grader: JSON schema + all fields must match.

| Model | Pass rate | Mean field score | Cost / 1k requests | p50 / p95 latency |
|---|---|---|---|---|
${runs.map((r) => row(r, r === o ? " (ESTIMATE: $5.49/h dedicated H100 × measured wall-clock at concurrency 8)" : r.price_verified === false ? " (price unverified)" : "")).join("\n")}

Fine-tune: job \`${state.job_id ?? "-"}\` (${state.job_status ?? "not started"}), base \`${BASE}\`, ${EPOCHS} epochs, LoRA,
training tokens ${state.training_tokens ?? "?"}, provider-reported price ${state.training_cost_usd ?? "?"}.

## Verdict

${o && f ? (o.passed >= f.passed * 0.98 ? "**Core claim holds**: the owned model is within 2% of (or above) the frontier model's pass rate on this eval." : "**Core claim NOT yet proven**: the owned model trails the frontier model. Next levers: a larger base (Qwen3.5 27B), more epochs, more data, or a constrained JSON output format.") : "Incomplete: see the steps printed by the script."}

## Sample failures

${runs.map((r) => `### ${r.label}\n${r.failures.slice(0, 5).map((x) => `- ${x.input} → \`${x.diff}\``).join("\n") || "- none"}`).join("\n\n")}
`;
  fs.writeFileSync(path.join("docs", "M0_RESULTS.md"), md);
  log("wrote docs/M0_RESULTS.md and demo/recordings/m0.json");
}

main().catch((e) => { console.error("M0 failed:", (e as Error).message); process.exit(1); });
