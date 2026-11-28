# 3-minute demo script

**Setup (before the meeting):** `npm run seed -- --reset --until=capture` (or click *Reset demo*, then step 1),
open `/demo` in one tab and `/traces` in another. If you have real numbers, `docs/M0_RESULTS.md` /
`demo/recordings/m0.json` populate the "Recorded real run (M0)" panel.
**No network?** Start with `DEMO_OFFLINE=true`. Everything below runs on simulated providers and the recorded M0 run.

Say this up front, once: *"The tickets are synthetic. Live numbers on this screen come from stand-in models
unless marked otherwise. The real frontier-vs-fine-tune numbers are in the M0 panel."*

| Time | Click | Say |
|---|---|---|
| 0:00 | `/demo`, the two yellow badges | "A support team runs ticket triage on a frontier API. It's high volume, repetitive and expensive, and it sends customer data out. They changed one line: the base URL." |
| 0:15 | Step **1 · Capture** → switch to **Traces**, open one | "Every call is now a trace. Emails and phone numbers are redacted before storage, and you see tokens, cost, latency, and why it was routed where." |
| 0:40 | Step **2 · Evaluate** → **Scoreboard** | "We turned their workflow into an eval: 300 real tickets with gold labels. Frontier passes X%. A small open model out of the box passes Y%. That gap is the business opportunity." |
| 1:00 | Step **3 · Train** | "Dataset v1: 1,200 examples. The eval items are held out automatically and checked for near-duplicates, so the score can't be faked. LoRA fine-tune of a small open model." |
| 1:20 | Scoreboard: `support-triage-v1` row + **M0 panel** | "Here's the owned model on the same eval, with its cost per thousand requests. The M0 panel has the real-provider run." *(Read the actual numbers; don't round up.)* |
| 1:40 | Step **4 · Promote & route** → **Savings** | "Promoted. Traffic now goes to the owned model, with an automatic fallback to the frontier model if the output is invalid. The savings page computes cost from real traffic and shows break-even volume for dedicated hosting." |
| 2:05 | Step **5** → **Failure inbox** | "New phrasing shows up in production: chargebacks and bank disputes. The model gets them wrong, and agents correct them in one click or via our feedback API." |
| 2:25 | Step **6 · Retrain → gate → promote** → task page, *Gate* column | "Corrections become dataset v2. We retrain, and the eval gate promotes only if it beats the current model on the same eval. It did, by +N points." |
| 2:45 | Step **7** + **Models → support-triage-v2 → Export weights / Model card** | "When a better base model ships, the same data and evals carry forward, re-run in one click. And it's theirs: download the adapter and model card with licence, dataset version and every eval score." |
| 3:00 | — | "Every company renting intelligence for a repeatable task is a customer. We make owning it a base-URL change." |

## Fallbacks

- A step errors: click **Run again** (steps are idempotent enough for a demo), or use the seeded state from `npm run seed`.
- Jobs are slow on Vercel Hobby: jobs advance while the page is open (the green "jobs running" pill). Locally, run `npm run worker`.
- Live mode (`DEMO_LIVE=true`): steps 1–2 call the real frontier model and Together. A real fine-tune takes 20–40 minutes plus endpoint deployment, so pre-run it and show the recorded results.
