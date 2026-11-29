# Compintel: own your intelligence

Stop renting intelligence from frontier APIs. Compintel sits in front of your existing OpenAI-style calls and
turns that traffic into **evals**, **training data** and a **fine-tuned model you own** (download the weights any
time). Each request then goes to the cheapest model that clears your quality bar.

| YC "Own Your Intelligence" job | Where it lives |
|---|---|
| Turn workflows into evals | Gateway capture → eval-set builder → 5 grader types → eval runs + side-by-side failures |
| Turn expertise into training data | Versioned datasets from traces + human corrections, eval hold-out, leakage check |
| Turn production failures into improvements | Fallback router, feedback API, failure inbox, retrain → eval gate → promote |
| Carry it forward with each new base model | "Re-run on new base model" on the same dataset + eval, compared with the current owned model |

**Status:** MVP. The full loop runs end to end with **simulated providers** (offline, labelled SIMULATED
everywhere) and has real adapters for OpenAI-compatible inference and Together AI fine-tuning, built against
the docs as of 2026-11-28 (see [docs/DECISIONS.md](docs/DECISIONS.md)). **Real-model proof (M0), zero budget:** on 300
held-out synthetic tickets a LoRA fine-tune of Qwen3-4B (free Colab T4) passes 99.0% vs 49.3% for Gemini 3.1
Flash-Lite (a low-cost hosted model, not frontier). Synthetic data makes this a best case; see
[docs/M0_RESULTS.md](docs/M0_RESULTS.md).

## Zero to captured traces in 5 minutes

Requires Node 22 and Postgres 16 binaries (or any Postgres URL in `DATABASE_URL`).

```bash
npm ci
```

```bash
npm run setup        # writes .env with random secrets, starts a local Postgres on :54329, runs migrations
```

```bash
npm run dev          # http://localhost:3000 → "Continue as demo user"
```

Then go to **Settings → Create key**, and send a request. `mock/frontier-sim` needs no provider key:

```bash
curl http://localhost:3000/api/v1/chat/completions \
  -H "Authorization: Bearer $OYI_API_KEY" -H "x-oyi-task: support-triage" -H "content-type: application/json" \
  -d '{"model":"mock/frontier-sim","messages":[{"role":"user","content":"Please refund $20 for ORD-123456, mail me at a@b.co"}]}'
```

Open **Traces** to see the redacted trace (`a@b.co` → `[REDACTED_EMAIL]`), with tokens, cost, latency and
the routing decision. To see the whole loop, open **Demo story** and click the seven steps, or run `npm run seed`.

### Adopting it in your app: change two lines

```ts
const client = new OpenAI({ baseURL: "https://<your-app>/api/v1", apiKey: process.env.OYI_API_KEY,
  defaultHeaders: { "x-oyi-task": "support-triage" } });
```

```python
client = OpenAI(base_url="https://<your-app>/api/v1", api_key=os.environ["OYI_API_KEY"],
                default_headers={"x-oyi-task": "support-triage"})
```

Model names: `gpt-5-mini` (→ OpenAI), `together/Qwen/Qwen3.5-9B`, `fireworks/...`, `mock/frontier-sim`.
Streaming works (`stream: true`, with `stream_options.include_usage`). Every response carries `x-oyi-trace-id`.
Send feedback with `POST /api/v1/feedback {trace_id, rating: "good"|"bad", corrected_output?}`.

## Real providers

Put keys in `.env` (`OPENAI_API_KEY`, `TOGETHER_API_KEY`), or let each organisation bring its own in
**Settings** (encrypted with AES-256-GCM). Then:

```bash
npm run m0           # M0 spike: frontier vs untuned base vs LoRA fine-tune on a 300-item eval (resumable)
```

Fine-tuned models on Together are served from a **dedicated endpoint** (billed per hour). The script prints the
`tg endpoints deploy` command, then `M0_ENDPOINT=<slug>/<endpoint> npm run m0` finishes the measurement. Delete
the endpoint afterwards.

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | `.env` + local Postgres + migrations |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Vitest: unit + integration (real Postgres, RLS isolation, full loop) |
| `npm run e2e` | Playwright: sign in → key → gateway → feedback → demo steps (needs `npm run build`) |
| `npm run seed [-- --reset]` | Runs the full demo story for the demo org and prints a gateway key |
| `npm run worker` | Local job runner (the same tick as Vercel Cron) |
| `npm run m0` | Real-provider spike, writes `docs/M0_RESULTS.md` + `demo/recordings/m0.json` |
| `npm run db:migrate` | Apply `supabase/migrations/*` to `DATABASE_URL` |

## Deploy (Vercel + Supabase)

1. Create a Supabase project. Enable email (magic link) auth, set the Site URL to your Vercel URL, and add
   `<url>/auth/callback` to the redirect URLs. Create private buckets `datasets`, `eval-results`, `exports`, `models`.
2. Apply migrations with `DATABASE_URL=<supabase connection string> npm run db:migrate` (or `supabase db push`).
3. Create a Vercel project from this repo. Set the env vars from `.env.example`: `DATABASE_URL` (the pooled
   connection string), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`, `SESSION_SECRET`, `CRON_SECRET`, `APP_URL`, and provider keys.
   Set `ALLOW_DEV_LOGIN=false` unless it's a demo-only deployment.
4. `vercel.json` registers the cron (`/api/cron/tick`). On Hobby it runs **once a day**, so jobs also advance
   while the dashboard is open (UI ticks). Pro allows one-minute cron.

For an investor demo without network access: `DEMO_OFFLINE=true` disables real providers, and the demo page shows
simulated runs plus the recorded real M0 results (`demo/recordings/m0.json`) once they exist.

## Layout

```
src/app/api/v1/*        OpenAI-compatible gateway + feedback API
src/app/(app)/*         dashboard (server components + server actions)
src/lib/providers/*     InferenceProvider / TrainingProvider: openai-compatible, together, fireworks (stub), mock
src/lib/services/*      gateway, routing, traces, evals, datasets, training, jobs, feedback, savings, model card, demo
src/lib/graders         exact · JSON schema + field match · regex · numeric · LLM judge
supabase/migrations     schema + RLS (supabase/local = auth stub for plain Postgres only)
docs/                   PLAN, DECISIONS, DEMO_SCRIPT, PITCH_TECH_SUMMARY, SCALE_PLAN, M0_RESULTS
```

## Honesty rules (enforced in code)

- Costs = recorded token counts × the price table in `src/lib/pricing.ts`. Each price carries its source and a
  verified flag, and unverified prices are labelled in the UI. Unknown prices show "–", never a guess.
- Anything produced by the simulation provider is stored with `is_simulated=true` and shown as **SIMULATED**.
  Synthetic data is flagged `is_synthetic`.
- Projections (savings at 1M requests/month) and counterfactuals are labelled as such on the page.
