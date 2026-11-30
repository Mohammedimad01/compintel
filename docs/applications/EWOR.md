# EWOR Fellowship application: drafts

Form: https://form.ewor.com (rolling admissions, reply within ~3 weeks). Everything below is draft text to
paste; character counts are checked against the form's limits. **[Brackets] = only you can fill this in.**
Nothing about you personally is invented here.

## Personal data

Fill in yourself: name, email, gender, date of birth, country of birth and residence, LinkedIn (required),
GitHub (optional: `https://github.com/Mohammedimad01`), CV.

## What mode are you in?

**Ideation Mode.** You have a live product and a benchmark, but no revenue; Traction Mode is for founders
already generating revenue.

## About you

**Biggest achievements** (no limit; they want outlier signals, with numbers). Answer these prompts honestly,
one line each, strongest first:

- What is the hardest or most impressive thing you have built or shipped? Users, revenue, downloads, stars?
- Any competition results, rankings, awards or scholarships, including from school or childhood?
- Anything you did unusually early or unusually fast (with the age or timeline)?
- Results at work: money saved or earned, systems you owned, people you led?
- Compintel itself, as a fact: you took it from idea to a live, tested product with a real benchmark on real
  models in [__] days. Only say how it was built in a way you'd stand behind in an interview.

**Education:** [your highest level].
**Previous startups:** [yes or no; if yes, name, what it did, and outcome].

## About your startup

**Describe your startup in 1-2 sentences** (251 characters)

> Compintel lets companies own the AI models behind their products: we turn their frontier-API traffic into evals and training data, fine-tune a smaller open model they own, and route each request to the cheapest model that clears their own quality bar.

**Role:** Founder & CEO [say "solo founder" if that's true].

**When did you start?** [your real start date. The repo's first commit is 28 November 2026; use an earlier date
if you worked on the idea before then].

**Website:** https://compintel-chi.vercel.app

**Who are your main competitors?** (581 / 750)

> Three groups. 1) The labs' own distillation (e.g. OpenAI stored completions): a cheaper model, but it stays on the lab's platform. 2) Model routers (Martian, Not Diamond): pick the best rented model per request, train nothing. 3) Fine-tuning platforms (OpenPipe, Predibase): both acquired in 2025 by CoreWeave and Rubrik, which shows the demand. Adjacent: eval and observability tools (Braintrust, LangSmith, Helicone). The biggest competitor is the status quo: teams keep paying frontier prices for narrow, repetitive tasks because moving off feels risky and nobody owns the eval.

**What sets you apart?** (633 / 750)

> Ownership plus a safety net. Customers keep exportable open weights (e.g. Apache-2.0 Qwen3) instead of a fine-tune locked to a lab, which labs can't offer without undercutting their own API. Every retrain must beat the production model on the customer's own eval before it ships, invalid answers fall back to the frontier model, and the eval carries forward to each new base model, so the eval, not any one set of weights, is the compounding asset. Adoption is a one-line base-URL change. Proof: a 4B model fine-tuned on a free T4 scored 99.0% vs 49.3% for Gemini 3.1 Flash-Lite on 300 held-out tickets (synthetic data, a best case).

**Co-founders:** [yes or no].
**Currently raising?** [Yes, if you are: pre-seed, $500K].
**Already raised?** [No, unless you have].

## Pitch yourself (video link, required)

EWOR wants to see **you**, not the product. Record a 60 to 90 second Loom or unlisted YouTube video, talking to
the camera, with the screen share optional. Suggested beats:

1. (10s) "I'm [name], building Compintel. [One line on your background.]"
2. (15s) The problem: "Every AI feature a company ships runs on a model it rents: the bill grows, the model
   changes without warning, and their data never becomes an asset they keep."
3. (20s) What you built: "Compintel turns that traffic into evals and training data, fine-tunes a smaller
   model they own, and only ships a new version if it beats the old one." Show the live demo for 10 seconds.
4. (15s) Proof: "On 300 held-out tickets, a 4B model I fine-tuned on a free GPU scored 99% against 49% for a
   hosted API model. It's synthetic data, so it's a best case; real customer traffic is next."
5. (15s) Why you, and what you want from EWOR: [your reason; e.g. intros to the first design partners and
   help with the pre-seed round].

The 54-second product video (`/video/compintel-demo.mp4`) is a good supporting link in "anything else", not a
replacement for this one.

## Anything else? (593 / 750)

> Live product: compintel-chi.vercel.app (click Open live demo; 3 min, no sign-up). 54s video: compintel-chi.vercel.app/video/compintel-demo.mp4. Code and benchmark (raw outputs, caveats): github.com/Mohammedimad01/compintel. Built end to end: OpenAI-compatible gateway with PII redaction, 5 grader types, leakage-checked datasets, fine-tune jobs, eval gate, routing with fallback, failure inbox, weight export, 36 automated tests. Honest status: no customers or revenue yet. Next 30 days: 20 interviews with teams running LLM features in production, 3 concierge runs on real logs, 1 paid pilot.

## Final questions

How you heard about EWOR: [your answer]. Consents: the two required ones; the optional ones are your choice
(sharing your profile with partner programmes can bring extra funding leads).
