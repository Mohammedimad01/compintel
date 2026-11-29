# M0 results: hosted API model vs owned model (REAL runs)

> **Baseline caveat:** the API baseline is gemini-3.1-flash-lite, Google's low-cost tier, **not** a frontier model. The Gemini
> frontier model's free tier allows 20 requests/day, too few for a 300-item eval. A frontier comparison needs a paid key.

Data: synthetic support tickets (seed 42). Eval = 300 items (20 dispute-pattern + standard),
training = 1200 examples. **Eval items are never in training.** Grader: JSON schema + all six fields must
match (amount ±0.01). One grader implementation scores every model.

| Model | Where it ran | Pass rate | Mean field score | Cost / 1k requests | p50 / p95 latency |
|---|---|---|---|---|---|
| hosted API, low-cost tier · gemini-3.1-flash-lite | gemini API | 49.3% (148/300) | 88.7% | $0.1434 | 1434 / 14527 ms |
| untuned base · Qwen/Qwen3-4B-Instruct-2507 | Tesla T4 (Colab), batch 16 | 19.3% (58/300) | 77.9% | n/a | 29514 / 31306 ms |
| owned · LoRA Qwen/Qwen3-4B-Instruct-2507 | Tesla T4 (Colab), batch 16 | 99.0% (297/300) | 99.8% | n/a | 25686 / 26901 ms |

Notes:
- **hosted API, low-cost tier · gemini-3.1-flash-lite**: cost: verified list price ($0.25/$1.5 per 1M in/out), incl. billed thinking tokens; the run itself used the free tier. Latency: end-to-end API latency from this cloud session, free tier (retry waits excluded; 21/300 calls took >10 s, which is free-tier queuing, so p95 overstates paid-tier latency). Tokens 75779 in / 16055 out.  Recorded 2026-11-28T14:16:51.465Z.
- **untuned base · Qwen/Qwen3-4B-Instruct-2507**: cost: free Colab GPU: no per-request price; hosting cost depends on deployment (see Savings break-even). Latency: batch wall-time per request at the batch size above, on a T4-class GPU. Tokens 76063 in / 14649 out.  Recorded 2026-11-29T08:05:10.449Z.
- **owned · LoRA Qwen/Qwen3-4B-Instruct-2507**: cost: free Colab GPU: no per-request price; hosting cost depends on deployment (see Savings break-even). Latency: batch wall-time per request at the batch size above, on a T4-class GPU. Tokens 76063 in / 9322 out.  Recorded 2026-11-29T08:05:10.451Z.
- Fine-tune: Qwen/Qwen3-4B-Instruct-2507, LoRA r=16, 2 epochs, 150 steps in 9191.2 s on Tesla T4 (loss 1.0843 → 0.0001); torch 2.14.1+cu130, transformers 5.24.1, peft 0.22.0.
- Latencies are not comparable one-to-one: an API round-trip from a cloud session vs batched generation on a free T4.

## Hard slice: 20 dispute/chargeback tickets

- hosted API, low-cost tier · gemini-3.1-flash-lite: 6/20
- untuned base · Qwen/Qwen3-4B-Instruct-2507: 1/20
- owned · LoRA Qwen/Qwen3-4B-Instruct-2507: 17/20

## Verdict

**The core claim holds on this eval.** The owned model passes 99.0% (297/300) vs hosted API, low-cost tier · gemini-3.1-flash-lite at 49.3% (148/300).

Fine-tuning moved the small model from 19.3% (58/300) to 99.0% (297/300).

## What this does and does not prove

- **Proves:** with 1,200 labelled examples and ~$0 of compute, a 4B open model you own learns a company's labelling
  conventions (priority/sentiment rules, the dispute→refund rule) that a hosted general model gets wrong out of the box.
- **Does not prove:** the same margin on real customer tickets. Train and eval come from the **same synthetic
  generator**, so the fine-tune learned that generator's rules; real data is noisier and labels are less consistent.
  Expect a lower number on real traffic. No eval ticket appears in training (exact match: 0; no eval ticket has
  5-gram Jaccard ≥ 0.7 with any training ticket).
- **Not yet compared:** a frontier-tier model (needs a paid key; see D26), and a priced owned-model deployment
  (see the Savings break-even; Colab compute is free and has no per-request price).

## Sample failures

### hosted API, low-cost tier · gemini-3.1-flash-lite
- Hello team, I've opened a dispute with my bank for ORD-503461 because nobody answered me. Would appreciate a reply this week. Very disappointed with t → `priority: "high" ≠ "medium"`
- Hey, I've opened a dispute with my bank for ORD-103458 because nobody answered me. Please prioritise this. I'm really frustrated. Sofia → `priority: "urgent" ≠ "high"`
- I've opened a dispute with my bank for ORD-828119 because nobody answered me. Whenever convenient. You can call me on +971 50 372 7646. Yusuf → `priority: "high" ≠ "low"; sentiment: "negative" ≠ "neutral"`
- Good morning, My card issuer is processing a chargeback for ORD-365687. Customers can't pay at checkout at all. You can call me on +971 50 726 3819. F → `sentiment: "negative" ≠ "neutral"; product: "web_app" ≠ null`
- Hi, Starting a chargeback on USD 135.74 unless this is reversed. No rush at all. Regards. You can call me on +971 50 642 5402. Maya → `priority: "high" ≠ "low"; sentiment: "negative" ≠ "neutral"`
- Hello team, Starting a chargeback on USD 339.44 unless this is reversed. When you get a chance, please take a look. Regards. Priya → `priority: "urgent" ≠ "medium"; sentiment: "negative" ≠ "neutral"`

### untuned base · Qwen/Qwen3-4B-Instruct-2507
- Hello team, I've opened a dispute with my bank for ORD-503461 because nobody answered me. Would appreciate a reply this week. Very disappointed with t → `priority: "high" ≠ "medium"; product: "web_app" ≠ null`
- Hey, I've opened a dispute with my bank for ORD-103458 because nobody answered me. Please prioritise this. I'm really frustrated. Sofia → `priority: "urgent" ≠ "high"; product: "web_app" ≠ null`
- I've opened a dispute with my bank for ORD-828119 because nobody answered me. Whenever convenient. You can call me on +971 50 372 7646. Yusuf → `priority: "high" ≠ "low"; sentiment: "negative" ≠ "neutral"; product: "web_app" ≠ null`
- Hello team, My card issuer is processing a chargeback for ORD-167225. This is costing us sales every minute. Very disappointed with the service so far → `priority: "high" ≠ "urgent"; product: "web_app" ≠ null`
- Hey, My card issuer is processing a chargeback for ORD-350426. We have a deadline this week. Very disappointed with the service so far. Karim → `product: "web_app" ≠ null`
- Good morning, My card issuer is processing a chargeback for ORD-365687. Customers can't pay at checkout at all. You can call me on +971 50 726 3819. F → `category: "billing" ≠ "refund"; priority: "high" ≠ "urgent"; sentiment: "negative" ≠ "neutral"; product: "web_app" ≠ null`

### owned · LoRA Qwen/Qwen3-4B-Instruct-2507
- Good morning, My card issuer is processing a chargeback for ORD-365687. Customers can't pay at checkout at all. You can call me on +971 50 726 3819. F → `category: "billing" ≠ "refund"`
- Hello team, I've opened a dispute with my bank for ORD-347935 because nobody answered me. Our whole team is blocked right now. This is unacceptable. K → `category: "billing" ≠ "refund"`
- My card issuer is processing a chargeback for ORD-148190. Several of our staff are affected. Thanks. Karim → `category: "billing" ≠ "refund"`
