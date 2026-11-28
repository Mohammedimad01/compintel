# Compintel: technical summary (one page)

**What it is:** an OpenAI-compatible gateway that turns a company's frontier-API traffic into evals, training data
and a fine-tuned model it owns. Each request is routed to the cheapest model that clears the company's own quality bar.
Adoption is one change: the base URL and key.

```mermaid
flowchart LR
  App[Customer app<br/>OpenAI SDK] -->|base URL swap| GW[Gateway<br/>/api/v1/chat/completions]
  GW -->|route: owned / canary / fallback| Owned[Owned model<br/>LoRA on open weights]
  GW -->|frontier or fallback| Frontier[Frontier API]
  GW -->|redacted trace| DB[(Postgres + RLS)]
  DB --> Evals[Eval sets + graders]
  DB --> Data[Versioned datasets<br/>eval hold-out, leakage check]
  FB[Feedback API + failure inbox] --> DB
  Data --> Train[TrainingProvider<br/>Together LoRA SFT]
  Train --> Reg[Model registry]
  Evals --> Gate{Eval gate}
  Reg --> Gate -->|promote if better| Owned
  Reg --> Export[Weights + model card]
```

## Maps to YC's four jobs

| Job | Built |
|---|---|
| Workflows → evals | Capture with PII redaction; eval sets from traces (dedupe, gold, manual corrections); graders: exact, JSON schema + field match, regex, numeric, LLM judge (prompt stored per result); cost/1k + p50/p95 per run; side-by-side failures |
| Expertise → training data | Datasets versioned from traces + corrections; every eval item held out; exact and near-duplicate leakage check; reproducible hyperparameters |
| Production failures → improvements | Fallback-on-invalid routing, feedback API, failure inbox, one-click retrain → eval gate → auto-promote only if better |
| Carry forward | Re-run the latest dataset + eval on a new base model; compare against the current owned model; export weights + licence |

## What's real vs simulated (as of this build)

| Real | Simulated / pending |
|---|---|
| Gateway (streaming), routing, fallback, redaction, traces, RLS multi-tenancy, eval engine and graders, dataset builder + leakage check, job runner, eval gate, registry, export path, savings math | **Model quality numbers in the demo** come from offline stand-ins (a rule-based "frontier" and a Naive Bayes "fine-tune"), labelled SIMULATED. Ticket data is synthetic. |
| Together AI fine-tuning adapter (upload, create, poll, download) and OpenAI-compatible inference, written against the docs as of 2026-11-28 | **M0, the real frontier-vs-fine-tune run, is not run yet: it needs API keys.** `npm run m0` produces it. |

## Measured results

- **Real providers:** pending M0 (`docs/M0_RESULTS.md`). No real model-quality or cost claim is made until it runs.
- **Simulation (mechanics only):** on the 300-item synthetic eval, the stand-in "frontier" passes 95.7%, the untuned
  stand-in 34.7%, the simulated fine-tune 76.0%, then **81.3% after one correction-driven retrain** (eval gate:
  promoted), and 82.7% on a "new base". Simulated cost/1k: $0.116 (frontier price) vs $0.047 (small-model price).
  These show the loop works. They are not evidence about LLMs.

## Economics we'll be honest about

A fine-tuned model on Together runs on a dedicated endpoint at **$5.49/h per H100** (≈ $4,008/month), not per
token. Owning is cheaper **above a break-even volume**, which the savings page computes from the customer's own
traffic and prices. For low-volume tasks: per-token LoRA hosting (Fireworks), or keep the frontier model. The
router supports both.

## Security posture

Postgres Row Level Security on every tenant table, with tests proving cross-org reads, writes and inserts fail.
Gateway keys are stored as SHA-256 hashes. Customer provider keys are encrypted with AES-256-GCM and not selectable
by the user role. PII is redacted before storage. Supabase magic-link auth verified with `getClaims()`. Append-only
audit log. Cron is protected by `CRON_SECRET`. No secrets in logs. Next: SOC 2, ISO 42001, RBAC/SSO, VPC/on-prem
(see SCALE_PLAN).

## Stack

Next.js 16 + TypeScript strict on Vercel · Supabase (Postgres, Auth, Storage) · Together AI (training/serving) ·
Zod · Vitest (36 tests, including RLS + the full loop) · Playwright e2e · GitHub Actions CI.
