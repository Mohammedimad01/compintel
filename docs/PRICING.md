# Pricing (early, 2026-11-29): research and rationale

Status: **placeholder prices for launch**, chosen by comparison with adjacent tools. They have not been tested
with buyers. Change them in `src/content/pricing.ts`; the website reads from there.

## What adjacent tools charge (checked 2026-11-29)

| Tool | What it is | Paid entry plan | Notes | Source |
|---|---|---|---|---|
| LangSmith | Tracing + evals | **$39 per seat / month** (Plus), 10k base traces/month included | Overage rates differ between sources | https://www.langchain.com/pricing |
| Helicone | AI gateway + observability | **$79 / month** flat (Pro), 10k requests + 1 GB included; Team $799 / month | One older snapshot lists $20/seat; recent sources agree on $79 | https://helicone.ai/pricing |
| Braintrust | Evals platform | **$249 / month** (Pro) | Its docs mention a launch promotion ending 2026-09-01, then $100/month; not confirmed | https://braintrust.dev/pricing |
| OpenPipe | Fine-tuning (acquired by CoreWeave, 2025) | Per token, e.g. from **$0.48 / 1M training tokens** | Third-party snapshots; platform status after the acquisition unconfirmed | https://docs.openpipe.ai/pricing/pricing |
| Together AI | Fine-tuning + serving | LoRA SFT **$0.34 / 1M tokens** (Qwen3.5 4B/9B), **$4 minimum** per job; dedicated H100 **$5.49 / hour** | Verified earlier (DECISIONS D4, D5) | https://docs.together.ai/docs/fine-tuning/pricing.md |

Third-party aggregators were used where official pages render client-side. Before quoting a competitor's
price anywhere public, re-check the live page. **The website does not name competitors' prices.**

## Our plans

| Plan | Price | Included | Why this number |
|---|---|---|---|
| Starter | **$0** | 1 task, 10,000 gateway requests / month, evals and datasets, 1 fine-tune / month | Matches the free tiers of gateway tools (Helicone, LangSmith ≈ 10k/month), so trying it costs nothing |
| Growth | **$149 / month** | 5 tasks, 250,000 requests / month (then $0.50 per 1,000), unlimited fine-tunes and evals, eval gate, weight export | Between an observability tool ($79) and an evals platform ($100 to $249). Compintel does both and trains, so it sits above the gateway tools and below the sum of the two |
| Scale | **$799 / month** | Unlimited tasks, 2,000,000 requests / month (then $0.30 per 1,000), canary and fallback routing, priority support | Same level as gateway team plans (Helicone Team $799). Fits companies already spending several thousand dollars a month on API calls |
| Enterprise | **Custom** | Self-hosting and custom terms | For data-residency and regulated buyers |

**Compute is passed through at cost.** Training and serving run on the customer's own provider account
(Together AI today, or their own GPUs) and are billed by that provider. We don't mark them up. This keeps our
gross margin on software and makes the savings page's break-even calculation the customer's real number.

**Sanity check against the value:** a team spending $5,000/month on one narrow task is the target. Growth
costs about 3% of that spend. The owned model has to save more than $149 plus its own hosting to be worth
it, and the savings page shows exactly when that happens.

## Open decisions (founder)

- Final prices, after the first 10 customer conversations.
- Whether overage is metered (as above) or sold in blocks.
- Annual discount, and a startup programme.
