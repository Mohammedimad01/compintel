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

EWOR wants to see **you**, not the product. Record about 90 seconds (≈230 words) on Loom (camera bubble +
screen share) or as an unlisted YouTube video. Title: "Mohammed Imad Thotan · Compintel · EWOR".

| Time | Shot | Say |
|---|---|---|
| 0:00–0:10 | **Face to camera**, smile, pause one beat before speaking | "Hi, I'm Mohammed Imad Thotan, founder of Compintel. Every company shipping AI today is renting its intelligence. I'm building the way to own it." |
| 0:10–0:25 | Face | "When a company ships an AI feature, every request goes to a model it doesn't control. The bill grows with every customer. The provider changes the model without asking. And every correction their team makes improves someone else's model." |
| 0:25–0:47 | **Screen**: compintel-chi.vercel.app → *Open live demo* → scroll the 7 steps → stop on the scoreboard | "Compintel fixes that with one line of code. Teams point their OpenAI calls at our gateway. We turn that traffic into evals and training data, fine-tune a small open model they own, and route requests to it. A new version ships only if it beats the old one on their own eval." |
| 0:47–1:05 | Screen: landing page *Results* section (99.0 / 49.3 / 19.3), then back to face | "And it works. I fine-tuned a four-billion-parameter open model on a free GPU. On three hundred held-out support tickets it scored ninety-nine percent; a hosted API model scored forty-nine. The data is synthetic, so that's a best case, but the product is live today, end to end." |
| 1:05–1:15 | **Face** | "[WHY YOU: one true, specific sentence, e.g. what you built before, or where you saw this problem first-hand.] I took Compintel from idea to a live, tested product with a real benchmark in [X] days." |
| 1:15–1:30 | Face, slow down, end on a smile | "Next: real company traffic. Twenty customer interviews, three pilots on real logs, and a first paying customer. EWOR's network would get me to those design partners faster. I'm Mohammed, this is Compintel, and I want every company to own its intelligence." |

**Filming checklist**

- Landscape, 1080p, camera at eye level, a window in front of you (not behind), quiet room, wired or AirPods mic.
- Plain background, simple dark top. Look into the lens, not at the screen.
- Don't read: put the six lines as bullet cues beside the lens. Speak a little slower than feels natural.
- Do 3 takes, keep the most natural one (energy beats polish). No music.
- Before recording: open the live demo and reset it, so the screen share starts clean.

The 54-second product video (`/video/compintel-demo.mp4`) is a good supporting link in "anything else", not a
replacement for this one.

## Anything else? (593 / 750)

> Live product: compintel-chi.vercel.app (click Open live demo; 3 min, no sign-up). 54s video: compintel-chi.vercel.app/video/compintel-demo.mp4. Code and benchmark (raw outputs, caveats): github.com/Mohammedimad01/compintel. Built end to end: OpenAI-compatible gateway with PII redaction, 5 grader types, leakage-checked datasets, fine-tune jobs, eval gate, routing with fallback, failure inbox, weight export, 36 automated tests. Honest status: no customers or revenue yet. Next 30 days: 20 interviews with teams running LLM features in production, 3 concierge runs on real logs, 1 paid pilot.

## Final questions

How you heard about EWOR: [your answer]. Consents: the two required ones; the optional ones are your choice
(sharing your profile with partner programmes can bring extra funding leads).
