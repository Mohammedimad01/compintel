# Scale plan: what changes after funding

Every row is a swap behind an interface that exists today, not a rewrite.

| Area | MVP (now) | After funding | Seam in the code today |
|---|---|---|---|
| Training | Managed LoRA SFT via `TrainingProvider` (Together; Fireworks stub) | RL with reward functions tied to customer KPIs (graders become rewards); our own GPU capacity (Modal, dedicated clusters); continuous learning from production | `src/lib/providers/types.ts` `TrainingProvider`; graders in `src/lib/graders` already produce scalar rewards; `model_versions.hyperparams` is free-form |
| Serving | Provider-hosted (Together dedicated endpoints; operator pastes the endpoint) | Automated endpoint lifecycle (`endpoints.create`, scale-to-zero), dedicated inference with latency SLAs, multi-LoRA on shared bases, a trained routing model | `InferenceProvider`; `model_versions.serving_provider/serving_model/cost_model`; `decideRoute()` is a pure function, so a learned router replaces it |
| Gateway | Next.js route handler | Standalone high-throughput gateway (Go/Rust or Node + uWS) with async trace shipping | `handleChatCompletion()` is framework-free; the route handler is ~20 lines |
| Jobs | `jobs` table + Vercel Cron + UI ticks | Queue/workflow engine (pgmq, Inngest or Temporal) with retries and visibility | `tick()` claims with `for update skip locked`; `advanceFineTune` / `advanceEvalRun` are idempotent steps that map 1:1 to workflow activities |
| Trace storage | Postgres | Analytics store for volume (ClickHouse), Postgres kept for metadata | `insertTrace()` is the single write path; savings/eval readers take queries |
| Deployment | Our cloud (Vercel + Supabase) | Customer VPC and on-prem/air-gapped (Docker/Helm); UAE and GCC data residency | Plain Postgres works today (`supabase/local` stub); `BlobStore` has local-FS and Supabase backends; no Vercel-only APIs in the core |
| Trust | RLS on every tenant table (tested), encrypted provider keys, hashed API keys, audit log, PII redaction | SOC 2, ISO 42001, RBAC, SSO/SAML, customer-managed keys, retention policies | `org_members.role` exists (owner/admin/member); `audit_log` is append-only; redaction runs before storage |
| Go-to-market | Self-serve | Forward-deployed engineers for enterprise: eval design, data programs, rollout | Eval sets, graders and rubrics are data, so FDEs author them without code changes |
| Billing | None | Usage-based + savings share; Stripe metering from traces | `traces` already has cost + tokens per request per org |
| Evaluation | Offline evals + eval gate | Online A/B on live traffic (canary exists), drift detection, per-segment evals | Canary routing + routing decision on every trace |

## Out of scope for v1 (by design)

Our own GPUs, RL, VPC/on-prem, billing, SOC 2, multi-region. See the table above for where each lands.

## Known MVP limits to fix first

1. Deploying a Together fine-tune is a manual CLI step (DECISIONS D3). Automate it with the endpoints API.
2. Fixed-capacity hosting makes owned models cheaper only above a break-even volume. The savings page shows it.
   Add per-token LoRA hosting (Fireworks) as a second serving option for low-volume tasks.
3. Dashboard writes go through the service layer with explicit `org_id` filters after an RLS-scoped ownership
   check. Move writes onto RLS-scoped transactions too.
4. LLM-judge runs bill the judge model's tokens, but those tokens aren't added to the run's cost yet.
