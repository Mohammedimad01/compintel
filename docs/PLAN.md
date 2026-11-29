# Compintel — MVP plan

> "Own Your Intelligence": point your OpenAI-style calls at us, and within days you own a specialised
> model, trained on your data, that matches your frontier model on *your* eval at a fraction of the cost.

Status: **approved to build** (founder instruction 2026-11-28: "start building, build quickly, deadline tonight").

## Progress (2026-11-28)

| Milestone | State |
|---|---|
| M0 | **Done (2026-11-29), zero budget:** Gemini 3.1 Flash-Lite 49.3% vs owned Qwen3-4B LoRA 99.0% (untuned 19.3%) on 300 held-out synthetic tickets; see M0_RESULTS.md for caveats. Frontier-tier comparison and the Together path still need paid keys. |
| M1 | Done: migrations + RLS (isolation tests), auth (magic link + dev login), orgs, hashed API keys, provider interfaces, streaming gateway with capture + redaction |
| M2 | Done: eval sets, 5 graders, chunked eval runs, comparison view |
| M3 | Done: dataset builder + leakage check, fine-tune jobs (cron/UI ticks), registry, promotion, 3 routing policies |
| M4 | Done: feedback API, failure inbox, retrain → gate → promote, re-run on new base, export + model card, savings |
| M5 | Seed, offline mode, demo script, pitch summary, scale plan, CI: done. **Vercel + Supabase deploy: needs your projects/credentials.** |

## 1. Product loop (each feature maps to one of YC's four jobs)

| Job | Module | What ships in the MVP |
|---|---|---|
| Workflows → evals | Capture + Evaluate | OpenAI-compatible gateway (streaming), JSONL/CSV import, PII redaction, eval-set builder (sample/dedupe/gold/corrections), 5 grader types, eval runs, side-by-side failures |
| Expertise → training data | Train | Versioned datasets from traces + human corrections, automatic eval hold-out, dedupe + leakage check, LoRA SFT jobs via `TrainingProvider`, model registry |
| Production failures → improvements | Serve + Improve | Promotion, routing (always / canary % / fallback-on-invalid), feedback API, failure inbox, retrain → eval gate → promote |
| Carry forward to new base models | Carry forward + Ownership | "Re-run on new base model", comparison vs current owned model, adapter/weights export + model card + licence |

Routing principle: the frontier model stays for what only it can do; every task is routed to the
cheapest model that clears the task's quality bar on the task's eval.

## 2. Architecture (one founder can run it)

```
Next.js 16 (App Router, TS strict) on Vercel
 ├─ /api/v1/chat/completions   gateway (OpenAI-compatible, SSE streaming)
 ├─ /api/v1/feedback           feedback API
 ├─ /api/cron/tick             advances jobs (Vercel Cron + UI-driven ticks)
 ├─ dashboard (server components + server actions)
 └─ src/lib
     ├─ providers/  InferenceProvider (openai-compatible, together, fireworks stub, mock)
     │              TrainingProvider  (together, fireworks stub, mock)
     ├─ graders/    exact, json-schema + field match, regex, numeric, llm-judge
     ├─ db/         postgres.js; user queries run with RLS claims set (role authenticated)
     └─ storage/    BlobStore (Supabase Storage | local fs)
Supabase: Postgres (+RLS on every tenant table), Auth (magic link), Storage (private buckets)
```

## 3. Milestones and acceptance criteria

| # | Milestone | Acceptance |
|---|---|---|
| M0 | **De-risking spike** | `npm run m0` measures the frontier model on a 300-item eval, fine-tunes one small open model on Together, serves it, measures it on the same eval, and writes `docs/M0_RESULTS.md` with score, cost/1k and p50/p95 from the real runs. **Blocked on API keys (see §6).** The script, synthetic data and graders are built and tested offline. |
| M1 | Foundation | Migrations + RLS + isolation tests green; magic-link auth; orgs; API keys (hashed); provider interfaces; gateway capture + streaming |
| M2 | Evaluate | Eval sets, all graders, eval runs (cron-advanced), comparison view |
| M3 | Train + serve | Dataset builder with leakage check, fine-tune jobs polled by cron, registry, promotion, 3 routing policies logged on traces |
| M4 | Improve + carry forward | Feedback API, failure inbox, retrain → gate → promote, re-run on new base, export + model card, savings dashboard |
| M5 | Demo + deploy | Seed data, `DEMO_OFFLINE=true`, Vercel + Supabase deploy, DEMO_SCRIPT, PITCH_TECH_SUMMARY, SCALE_PLAN, CI green |

Because of tonight's deadline, M1–M5 are built in one pass with tests at each layer; M0 stays a
separate script so the core claim can be proven independently as soon as keys arrive.

## 4. Risks (and mitigations)

1. **Fine-tuned models on Together are served on dedicated endpoints, billed per minute even when idle.**
   Verified 2026-11-28 (see DECISIONS D3). Owned-model cost is then *fixed* (≈ $5.49/h per H100
   replica ≈ $4,008/month at 730 h), not per token. The savings story only holds above a break-even
   volume. Mitigation: the savings dashboard computes break-even explicitly from real traffic; we
   evaluate per-token serverless LoRA on Fireworks as the second adapter (open question Q3).
2. **Small model quality gap.** The M0 gate exists for this. Levers: Qwen3.5 9B instead of 4B, more
   epochs, schema-constrained prompts, output-only loss (`train_on_inputs: "auto"`), more data.
3. **Vercel Hobby cron runs at most once per day.** Mitigation: jobs also advance from UI-driven
   ticks (authenticated, org-scoped) and from `npm run worker` locally; Vercel Pro gives 1-minute cron.
4. **Serverless function time limits** for eval batches: jobs are processed in small idempotent chunks.
5. **Frontier pricing drift**: prices live in one table (`src/lib/pricing.ts`) with source URL and
   verified date; costs are computed from real token counts × that table.

## 5. Open questions

- Q1 Product name: working name "Compintel" (placeholder in the prompt). Confirm.
- Q2 Frontier baseline: OpenAI `gpt-5-mini`-class or Anthropic? Default is configurable per task.
- Q3 Serving: accept dedicated-endpoint economics on Together, or prioritise Fireworks serverless LoRA?
- Q4 Promotion threshold default (we use +0.0 points: "must be at least as good").
- Q5 Demo task: support-ticket triage + extraction (built) vs invoices.

## 6. What I need from you

1. **Together AI API key** (fine-tuning + serving) and **OpenAI API key** (frontier baseline) to run
   M0 for real. You can put them in `.env` (`TOGETHER_API_KEY`, `OPENAI_API_KEY`) and run
   `npm run m0`, or provide them to the session as network secrets.
2. A **Supabase project** (URL, anon key, service-role key, DB connection string) and a **Vercel
   project** to deploy M5.
3. Answers to Q1–Q5.
