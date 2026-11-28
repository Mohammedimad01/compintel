# M0 results: NOT RUN YET

M0 (frontier vs untuned base vs LoRA fine-tune, real providers, same 300-item eval) needs `OPENAI_API_KEY` and
`TOGETHER_API_KEY`. None were available when this build was made, so **no real-model result exists yet**, and
nothing in the product or the pitch claims one.

Run it with:

```bash
npm run m0
```

It's resumable. It stops after the fine-tune completes and prints the `tg endpoints deploy` command for the
dedicated endpoint. Then `M0_ENDPOINT=<slug>/<endpoint> npm run m0` finishes. This file is then overwritten with
the measured pass rate, mean field score, cost per 1k requests and p50/p95 latency for each model.

Expected spend (verified prices, DECISIONS D4–D6): fine-tune ≈ 1,200 examples × ~400 tokens × 3 epochs ≈ 1.4M
tokens × $0.34/1M, so the **$4.00 minimum** applies. Dedicated H100 endpoint: $5.49/h while deployed (the eval takes
minutes, so delete it right after). Frontier eval: 300 requests (a few cents at gpt-5-mini-class prices).
