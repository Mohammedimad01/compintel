/**
 * SIMULATION ONLY: a multinomial Naive Bayes "fine-tune" used by the offline training provider.
 * It genuinely learns from the dataset (so adding corrected failures genuinely changes it),
 * but it is not an LLM, and every result it produces is labelled SIMULATED.
 */
import { extractAmount, extractOrder, ticketBody } from "./heuristics";
import { extractJson } from "@/lib/json";

type FieldModel = { classes: Record<string, { docs: number; tokens: number; counts: Record<string, number> }>; vocab: number };
export type NbModel = { kind: "nb"; version: 1; ngrams: 1 | 2; alpha: number; nDocs: number; fields: Record<string, FieldModel> };

const FIELDS = ["category", "priority", "sentiment", "product"] as const;

function tokens(text: string, ngrams: 1 | 2): string[] {
  const words = text.toLowerCase().replace(/ord-\d+/g, " ordid ").replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
  if (ngrams === 1) return words;
  const out = [...words];
  for (let i = 0; i + 1 < words.length; i++) out.push(`${words[i]}_${words[i + 1]}`);
  return out;
}

export function trainNb(examples: { input: string; target: string }[], opts: { ngrams: 1 | 2; alpha: number }): NbModel {
  const fields: NbModel["fields"] = {};
  const vocab = new Set<string>();
  for (const f of FIELDS) fields[f] = { classes: {}, vocab: 0 };
  for (const ex of examples) {
    const parsed = extractJson(ex.target);
    if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) continue;
    const label = parsed.value as Record<string, unknown>;
    const toks = tokens(ticketBody(ex.input), opts.ngrams);
    toks.forEach((t) => vocab.add(t));
    for (const f of FIELDS) {
      const cls = String(label[f] ?? "null");
      const c = (fields[f]!.classes[cls] ??= { docs: 0, tokens: 0, counts: {} });
      c.docs++;
      for (const t of toks) { c.counts[t] = (c.counts[t] ?? 0) + 1; c.tokens++; }
    }
  }
  for (const f of FIELDS) fields[f]!.vocab = vocab.size;
  return { kind: "nb", version: 1, ngrams: opts.ngrams, alpha: opts.alpha, nDocs: examples.length, fields };
}

export function predictNb(model: NbModel, userContent: string): string {
  const toks = tokens(ticketBody(userContent), model.ngrams);
  const out: Record<string, unknown> = {};
  for (const f of FIELDS) {
    const fm = model.fields[f];
    let best = "null", bestLp = -Infinity;
    const total = Object.values(fm?.classes ?? {}).reduce((s, c) => s + c.docs, 0) || 1;
    for (const [cls, c] of Object.entries(fm?.classes ?? {})) {
      let lp = Math.log(c.docs / total);
      for (const t of toks) lp += Math.log(((c.counts[t] ?? 0) + model.alpha) / (c.tokens + model.alpha * (fm!.vocab || 1)));
      if (lp > bestLp) { bestLp = lp; best = cls; }
    }
    out[f] = best === "null" ? null : best;
  }
  out.order_id = extractOrder(userContent);
  out.amount = extractAmount(ticketBody(userContent));
  return JSON.stringify({ category: out.category, priority: out.priority, sentiment: out.sentiment, product: out.product, order_id: out.order_id, amount: out.amount });
}
