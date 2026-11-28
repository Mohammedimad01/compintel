# M0 results: hosted API model vs owned model (REAL runs)

> **Baseline caveat:** the API baseline is gemini-3.1-flash-lite, Google's low-cost tier, **not** a frontier model. The Gemini
> frontier model's free tier allows 20 requests/day, too few for a 300-item eval. A frontier comparison needs a paid key.

Data: synthetic support tickets (seed 42). Eval = 300 items (20 dispute-pattern + standard),
training = 1200 examples. **Eval items are never in training.** Grader: JSON schema + all six fields must
match (amount ±0.01). One grader implementation scores every model.

| Model | Where it ran | Pass rate | Mean field score | Cost / 1k requests | p50 / p95 latency |
|---|---|---|---|---|---|
| hosted API, low-cost tier · gemini-3.1-flash-lite | gemini API | 49.3% (148/300) | 88.7% | $0.1434 | 1434 / 14527 ms |

Notes:
- **hosted API, low-cost tier · gemini-3.1-flash-lite**: cost: verified list price ($0.25/$1.5 per 1M in/out), incl. billed thinking tokens; the run itself used the free tier. Latency: end-to-end API latency from this cloud session, free tier (retry waits excluded; 21/300 calls took >10 s, which is free-tier queuing, so p95 overstates paid-tier latency). Tokens 75779 in / 16055 out.  Recorded 2026-11-28T14:16:51.465Z.

- Latencies are not comparable one-to-one: an API round-trip from a cloud session vs batched generation on a free T4.

## Verdict

Incomplete: run the missing steps.


## Sample failures

### hosted API, low-cost tier · gemini-3.1-flash-lite
- Hello team, I've opened a dispute with my bank for ORD-503461 because nobody answered me. Would appreciate a reply this week. Very disappointed with t → `priority: "high" ≠ "medium"`
- Hey, I've opened a dispute with my bank for ORD-103458 because nobody answered me. Please prioritise this. I'm really frustrated. Sofia → `priority: "urgent" ≠ "high"`
- I've opened a dispute with my bank for ORD-828119 because nobody answered me. Whenever convenient. You can call me on +971 50 372 7646. Yusuf → `priority: "high" ≠ "low"; sentiment: "negative" ≠ "neutral"`
- Good morning, My card issuer is processing a chargeback for ORD-365687. Customers can't pay at checkout at all. You can call me on +971 50 726 3819. F → `sentiment: "negative" ≠ "neutral"; product: "web_app" ≠ null`
- Hi, Starting a chargeback on USD 135.74 unless this is reversed. No rush at all. Regards. You can call me on +971 50 642 5402. Maya → `priority: "high" ≠ "low"; sentiment: "negative" ≠ "neutral"`
- Hello team, Starting a chargeback on USD 339.44 unless this is reversed. When you get a chance, please take a look. Regards. Priya → `priority: "urgent" ≠ "medium"; sentiment: "negative" ≠ "neutral"`
