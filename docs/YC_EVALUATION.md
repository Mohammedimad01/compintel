# Compintel: sceptical YC-style evaluation (2026-11-29)

Method: the startup-idea-evaluator rubric (12 weighted dimensions, anti-generosity caps, hard gates), in
Accelerator Readiness mode. Claims are tagged **Fact** (sourced), **Founder's claim**, or **Assumption**.

**Assumptions** (not yet supplied, so scored conservatively):
- Founder background and customer access are unknown → founder–market fit scored as an interested outsider.
- No customer conversations, waitlist, LOIs or pilots yet → customer evidence scored as none.
- Target customer = software companies already spending on frontier-model APIs for narrow, repetitive tasks. Geography: global.

## 1. Verdict

**PIVOT (narrow the wedge): 54/100** · Confidence: **Low** (Evidence on 20/100 weight) · no hard gate fires

- **Why this verdict:** it rests on zero customer evidence and unknown founder–market fit. YC's
  first two questions are exactly those.
- **Strongest point:** the technical claim is already proven on real hardware. A 4B open model the company owns,
  LoRA-tuned on 1,200 examples on a free GPU, scored 99.0% on 300 held-out tickets. Google's Gemini 3.1 Flash-Lite
  scored 49.3% on the same tickets. The data is synthetic.
- **Most likely killer:** a crowded field. Funded companies sold this idea; two were acquired. The labs sell
  distillation that keeps customers on their models. Without a sharp wedge and a channel, this becomes "one more
  fine-tuning platform".

"Pivot" here means *keep the insight, narrow the customer*. It does not mean abandon the idea. See §9.

## 2. One-line pitch

"We help software teams that rent frontier models for repetitive tasks **own** a smaller model that does that job
better and cheaper. They turn their own traffic into evals and training data, and a regression gate means
quality never silently drops."

## 3. Scorecard

| # | Dimension | Wt | Score | Points | Justification | Tag |
|---|---|---|---|---|---|---|
| 1 | Problem severity & urgency | 12 | 3/5 | 7.2 | API cost, vendor dependence and silent model changes are real for high-volume narrow tasks. Not yet heard from a single customer. | Assumption |
| 2 | Founder–market fit | 12 | 2/5 | 4.8 | Founder background not supplied. The fast end-to-end build shows execution, not domain access. | Assumption |
| 3 | Market size & growth | 10 | 3/5 | 6.0 | Every company with LLM API spend is a candidate, but there is no bottom-up sizing yet (method in §10). | Assumption |
| 4 | Why now | 8 | 4/5 | 6.4 | (a) YC's W27 RFS: open-weight models are competitive with frontier models on meaningful benchmarks. (b) M0: LoRA on a free T4 took a 4B model from 19.3% to 99.0%. | Evidence |
| 5 | Customer evidence & demand | 10 | 1/5 | 2.0 | None yet. Demand cap applies. | Assumption |
| 6 | Unique insight | 8 | 3/5 | 4.8 | "The eval set and dataset are the durable asset; weights are disposable and re-trained on each new base." Plausible, not yet proven with customers. | Assumption |
| 7 | Competition & differentiation | 7 | 2/5 | 2.8 | OpenPipe (→ CoreWeave, 2025) and Predibase (→ Rubrik, 2025, reported $100M+) sold distillation. OpenAI sells distillation from stored completions. Martian and Not Diamond sell routing. | Evidence |
| 8 | Defensibility / moat | 8 | 3/5 | 4.8 | Plausible counter-positioning: labs can't sell "leave our models with exportable weights". Switching costs grow with each customer's evals. Not started. | Assumption |
| 9 | Distribution & GTM | 8 | 2/5 | 3.2 | Adoption is a base-URL change (low friction), but no channel is named or tested. | Assumption |
| 10 | Business model | 7 | 3/5 | 4.2 | Clear payer (teams with API spend). Price is a hypothesis; economics unknown. | Assumption |
| 11 | Scalability | 5 | 3/5 | 3.0 | Mostly software. GPU hosting is a fixed cost per owned model, so margin depends on volume (break-even page). | Assumption |
| 12 | Execution feasibility | 5 | 5/5 | 5.0 | Full loop live at compintel-chi.vercel.app; 36 tests; real M0 run. | Evidence |
| | **Total** | 100 | | **54.2 → 54** | Caps applied: Assumption cap (dims 1, 3, 6, 8, 10, 11 ≤ 3); Demand cap (dim 5 ≤ 2) | |

Evidence weight: dims 4 + 7 + 12 = 20/100, so confidence is **Low**.
**What moves the score fastest:**
- Dim 5 from 1 to 4 (pilots in use) adds 6 points.
- Dim 2 from 2 to 4 adds 4.8.
- Dim 9 from 2 to 4 (a tested channel) adds 3.2.

Those three take it to about 68 (Validate First). A paid pilot (dim 5 = 5) takes it to about 70.

## 4. YC 10-question check

| # | Question | Result | Reason |
|---|---|---|---|
| 1 | Founder–market fit? | **Weak** | Unknown. Needs a lived story (did you pay a frontier-API bill you couldn't control?). |
| 2 | How big is the market? | Weak | Large in principle (all LLM API spend on narrow tasks); unsized. |
| 3 | How acute is the problem? | Weak | Acute only for high-volume, narrow, structured tasks. Unproven with buyers. |
| 4 | Competition? | **Pass** | Competition exists and two exits validate demand. Not a "no competitors" red flag. |
| 5 | Do you want it / know people who want it? | Weak | Not yet shown. |
| 6 | Recently possible/necessary? | **Pass** | Open-weight parity plus cheap LoRA (M0 shows it on a free GPU). |
| 7 | Good proxies? | **Pass** | OpenPipe and Predibase exits; OpenAI shipping distillation. |
| 8 | Work on it for years? | Unknown | Founder to answer. |
| 9 | Scalable? | Pass | Software loop; per-customer GPU cost is the watch item. |
| 10 | Good idea space? | **Pass** | Evals, routing, regression gates and data tooling are all nearby pivots. |

**Paul Graham lens:**
- **Organic or made-up:** it is currently "sitting-down" (from an RFS, not lived pain), so make it organic by
  finding the user.
- **Well or wide:** pick one deep well (one high-volume task, one buyer type).
- **Schlep:** eval curation, data hygiene and serving are real schlep. Most teams avoid them, so they are an
  advantage.

## 5. Thiel 7 and why now

- **Engineering:** incremental tech, with a 10x outcome on narrow tasks (M0: 49% → 99% on synthetic data).
- **Timing:** right. Open weights are good enough and LoRA is cheap.
- **Monopoly:** start with one task type and own it.
- **People:** unknown.
- **Distribution:** the weakest point.
- **Durability:** the eval asset compounds per customer.
- **Secret:** ownership plus a regression gate beats "cheaper tokens".

**Why now (Idealab: timing is the top predictor):** the shift is open-weight models reaching frontier-competitive
quality on meaningful benchmarks (YC W27 RFS, Fact), plus cheap LoRA. Timing looks right, not early. The risk is
being late against the labs' own distillation features.

## 6. Top 5 risks

| Risk | Type | L | I | Mitigation |
|---|---|---|---|---|
| Labs make distillation good enough and customers don't value ownership | Platform / market | M | H | Sell ownership where it matters: data residency, regulated industries, model-change risk. Weights export is a feature the labs won't match. |
| Synthetic 99% doesn't hold on real traffic | Product | H | H | Run M0 on one real customer's logs before any claim. Publish the real number either way. |
| GPU hosting cost kills margin at low volume | Business model | M | M | Break-even page (exists). Serverless LoRA providers or batch serving; only route volume above break-even. |
| No channel to first 10 customers | GTM | H | H | Founder-led outbound to teams publicly complaining about API bills or outages. Open-source the gateway as a lead magnet. |
| Customers won't send production data to a startup | Trust | M | H | Self-host option; redaction by default (exists); a per-tenant encryption story. |

## 7. Killer assumptions (testable)

1. Teams with ≥ $5k/month of API spend on one narrow task will let a startup capture and train on that traffic.
2. A fine-tuned small model matches the frontier model on **their real data** for at least one high-volume task.
3. They will pay for ownership plus the regression gate, not just for cheaper tokens.

## 8. Validation plan (next 14–30 days)

| # | Experiment | Tests | Cost/time | Success metric | Threshold to proceed |
|---|---|---|---|---|---|
| 1 | 20 Mom-Test interviews with eng leads who run LLM features in production ("last month's bill? last time a model change broke you?") | 1, 3 | 2 weeks | Count with a specific, recent, costly incident | ≥ 8 of 20 |
| 2 | Concierge M0 on a real customer's export (they send 2k logs; we return the eval + owned-model numbers) | 2 | 1 week each | Owned model within 2 pts of their frontier model | ≥ 2 of 3 |
| 3 | Paid pilot offer after #2 | 3 | 2 weeks | Signed pilot at any price | ≥ 1 paid, or 3 LOIs |
| 4 | Landing-page smoke test with "Run M0 on my data" CTA | 1 | 1 week | Qualified sign-ups (company email, stated spend) | ≥ 15 |

## 9. Pivot options (the score is under 65: keep the insight, narrow it)

- **Eval and regression gate first:** sell "your model never silently gets worse", for any provider, then upsell
  ownership. This addresses an acute pain (silent regressions) with an easier purchase.
- **Vertical wedge: support-ticket triage for support-ops platforms:** M0 already proves this task. A single
  buyer type shortens sales.
- **Sovereignty buyers:** regulated or data-residency-bound companies that cannot keep sending data to a US API.
  Ownership becomes a requirement, not a nice-to-have.

## 10. JTBD, Lean Canvas and AI checks

- **JTBD:**
  - Functional: "make this LLM feature cheaper and stable without a quality drop".
  - Emotional: "stop worrying about the vendor changing or raising prices".
  - Social: "show the CFO that AI spend is under control".
  - Current alternative: keep paying the frontier API and hope.
- **Lean Canvas:**
  - Problem: rented intelligence (cost, drift, lock-in).
  - Segment: teams with narrow, high-volume LLM tasks.
  - UVP: an owned model that is better on your task, gated so it never gets worse.
  - Solution: gateway → evals → LoRA → gate → route.
  - Channels: **weak**.
  - Revenue: hypothesis.
  - Costs: GPU hosting, inference.
  - Metrics: volume routed to the owned model, pass rate versus frontier, $ saved.
  - Unfair advantage: **missing** until the founder story or customer data exists.
- **Market sizing method (not yet done):** count the companies with ≥ $X/month of API spend on narrow tasks ×
  share routable to an owned model × price. Use interviews to fill X and the share; until then, no number is
  claimed.
- **AI checks:**
  - **Thin-wrapper risk:** moderate. Labs ship distillation, but not exportable open weights, so counter-positioning holds.
  - **Compounding asset:** per-customer evals and corrections.
  - **Inference cost:** fixed GPU $/hour, so value only above break-even volume.
  - **Wrong answers:** fallback to the frontier model on invalid output, plus the eval gate.

**Biases spotted:**
- **Solution-first thinking:** built the loop before talking to a buyer.
- **Synthetic-proof overconfidence:** 99% on same-generator data is a best case.

## 11. Accelerator readiness (YC)

| Application theme | Current answer | Grade | What would make it strong |
|---|---|---|---|
| Company in ~50 characters | "Own the model that runs your AI features" | Strong | — |
| What are you making? | Gateway → evals → owned fine-tune → gated routing; live | Strong | A 60-second demo video |
| Why this idea / why you? | Not supplied | **Missing** | A personal incident with rented models; relevant past work |
| How do you know people need it? | Technical proof only (M0) | **Thin** | Interview count + a concierge result on real data |
| Competitors / what you understand that they don't | Distillers (OpenPipe, Predibase), lab distillation, routers; insight: the eval is the asset and ownership is the counter-position | Strong-ish | One customer quote that confirms it |
| Progress | Live MVP, real M0 run, tests, CI | Thin | Users. Any number of real users. |
| How will you make money? | Hypothesis | Thin | A price someone agreed to |
| Founders | Not supplied | **Missing** | Names, background, something impressive each has built |

**Readiness call: apply after one milestone:** 20 interviews plus **one concierge M0 on real customer data**.
The single highest-value fix is a real customer's data through M0, because it turns the strongest current asset
(the technical proof) into evidence of demand.

## Sources

- YC W27 Requests for Startups, "Own Your Intelligence" (Jon Xu), via https://fourweekmba.com/ai-yc-names-11-startup-ideas-as-ai-bottlenecks-move-past-models/ and https://beinsure.com/news/y-combinators-winter-2027-startup-priorities/ (official page: https://ycombinator.com/rfs)
- OpenPipe acquired by CoreWeave (2025): https://geekwire.com/2025/coreweave-to-acquire-openpipe-a-seattle-area-reinforcement-learning-startup/, https://latent.space/wiki/openpipe-cf55dcb1/
- Rubrik acquires Predibase (June 25 2025, reported $100M+): https://siliconangle.com/2025/06/25/rubrik-acquires-llm-tooling-startup-predibase-reported-100m/
- OpenAI model distillation (stored completions): https://openai.com/index/api-model-distillation/; Azure stored completions export limits: https://learn.microsoft.com/en-us/azure/ai-services/openai/how-to/stored-completions
- Martian $9M seed (routing): https://techcrunch.com/2023/11/15/martians-tool-automatically-switches-between-llms-to-reduce-costs/; Not Diamond: https://venturebeat.com/ai/not-diamond-automatically-routes-your-query-to-the-best-llm
- M0 measurements: docs/M0_RESULTS.md (this repo)
