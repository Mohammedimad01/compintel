/**
 * Early pricing shown on the website. Placeholder prices chosen by comparison with adjacent tools
 * (research and sources: docs/PRICING.md). Change here; the landing page reads this file.
 */
export type Plan = { name: string; price: string; cadence?: string; blurb: string; features: string[]; featured?: boolean };

export const PLANS: Plan[] = [
  {
    name: "Starter",
    price: "$0",
    blurb: "Capture one workflow and see where an owned model would win.",
    features: ["1 task", "10,000 gateway requests a month", "Evals, graders and datasets", "1 fine-tune a month", "Redaction and encrypted provider keys"],
  },
  {
    name: "Growth",
    price: "$149",
    cadence: "per month",
    blurb: "For a team moving its first workflows onto models it owns.",
    features: ["5 tasks", "250,000 requests a month, then $0.50 per 1,000", "Unlimited fine-tunes and eval runs", "Eval gate and automatic retrain from corrections", "Weight export and model cards"],
    featured: true,
  },
  {
    name: "Scale",
    price: "$799",
    cadence: "per month",
    blurb: "For companies routing most of their AI traffic through owned models.",
    features: ["Unlimited tasks", "2,000,000 requests a month, then $0.30 per 1,000", "Canary and fallback routing policies", "Savings and break-even reporting", "Priority support"],
  },
  {
    name: "Enterprise",
    price: "Custom",
    blurb: "Self-hosting and custom terms for data-residency and regulated teams.",
    features: ["Everything in Scale", "Self-hosted gateway", "Custom retention", "Custom contract"],
  },
];

export const COMPUTE_NOTE =
  "Training and serving run on your own provider account (Together AI today, or your own GPUs) and are billed by that provider at its prices. We don't mark compute up.";
