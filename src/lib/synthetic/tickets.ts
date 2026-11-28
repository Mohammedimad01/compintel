/**
 * SYNTHETIC demo task: triage + field extraction for customer-support tickets of a fictional
 * payments company ("Northwind Pay"). Every record is generated here with a known gold label.
 * Nothing in this file is real customer data.
 */
import type { ChatMessage } from "@/lib/redact";

export const TASK_SLUG = "support-triage";
export const CATEGORIES = ["billing", "refund", "bug", "account_access", "feature_request", "shipping", "cancellation", "other"] as const;
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const SENTIMENTS = ["positive", "neutral", "negative"] as const;
export const PRODUCTS = ["web_app", "mobile_app", "api", "hardware"] as const;

export type TicketLabel = {
  category: (typeof CATEGORIES)[number];
  priority: (typeof PRIORITIES)[number];
  sentiment: (typeof SENTIMENTS)[number];
  product: (typeof PRODUCTS)[number] | null;
  order_id: string | null;
  amount: number | null;
};

export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["category", "priority", "sentiment", "product", "order_id", "amount"],
  properties: {
    category: { enum: [...CATEGORIES] },
    priority: { enum: [...PRIORITIES] },
    sentiment: { enum: [...SENTIMENTS] },
    product: { enum: [...PRODUCTS, null] },
    order_id: { type: ["string", "null"] },
    amount: { type: ["number", "null"] },
  },
} as const;

export const SYSTEM_PROMPT = `You triage customer-support tickets for Northwind Pay.
Return ONLY a JSON object with exactly these keys:
- "category": one of ${CATEGORIES.join(", ")}
- "priority": one of ${PRIORITIES.join(", ")}
- "sentiment": one of ${SENTIMENTS.join(", ")}
- "product": one of ${PRODUCTS.join(", ")}, or null if not mentioned
- "order_id": the order id (format ORD-123456) or null
- "amount": the money amount mentioned as a number (no currency), or null
Rules: "refund" = customer asks for money back (including disputes/chargebacks); "billing" = questions or errors on charges/invoices without asking for money back; "cancellation" = wants to close/cancel the account or plan.`;

export type SyntheticRecord = {
  id: string;
  split: "history" | "production";
  pattern: "standard" | "dispute";
  messages: ChatMessage[];
  gold: TicketLabel;
};

// ── deterministic PRNG ───────────────────────────────────────────
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = () => number;
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const chance = (r: Rng, p: number) => r() < p;

const FIRST = ["Amira", "Omar", "Lena", "Rahul", "Sofia", "Chen", "Fatima", "Jonas", "Priya", "Yusuf", "Maya", "Diego", "Noor", "Ethan", "Hana", "Karim"];
const LAST = ["Haddad", "Patel", "Novak", "Kim", "Rossi", "Okafor", "Silva", "Mansour", "Berg", "Tanaka", "Ali", "Moreau"];

const PRODUCT_WORDS: Record<(typeof PRODUCTS)[number], readonly string[]> = {
  web_app: ["the web dashboard", "your website", "the dashboard in Chrome", "the merchant portal"],
  mobile_app: ["the iOS app", "the Android app", "your mobile app", "the app on my phone"],
  api: ["the payments API", "your webhook", "the Node SDK", "the REST API"],
  hardware: ["the card reader", "my POS terminal", "the countertop device", "the tap-to-pay reader"],
};

const PRIORITY_CUES: Record<(typeof PRIORITIES)[number], readonly string[]> = {
  urgent: ["Production is down for us.", "Our whole team is blocked right now.", "This is costing us sales every minute.", "URGENT: we need this fixed today.", "Customers can't pay at checkout at all."],
  high: ["Please prioritise this.", "We have a deadline this week.", "Several of our staff are affected.", "This is quite important for us."],
  medium: ["Would appreciate a reply this week.", "When you get a chance, please take a look.", "Let me know what you find.", ""],
  low: ["No rush at all.", "Just curious, low priority.", "Whenever convenient.", "Not important, just wondering."],
};

const SENTIMENT_CUES: Record<(typeof SENTIMENTS)[number], readonly string[]> = {
  negative: ["I'm really frustrated.", "This is unacceptable.", "Very disappointed with the service so far.", "Honestly fed up with this."],
  positive: ["Love the product otherwise!", "Thanks so much, you've been great.", "Big fan of Northwind, keep it up!"],
  neutral: ["", "Thanks.", "Regards."],
};

type Ctx = { order: string; amount: string; amountNum: number; product: string };

const CORE: Record<(typeof CATEGORIES)[number], ((c: Ctx) => string)[]> = {
  billing: [
    (c) => `My invoice for order ${c.order} shows ${c.amount} but I expected less. Can you explain the charge?`,
    (c) => `I was charged ${c.amount} this month and I don't understand the fee breakdown.`,
    () => `Which plan am I on, and why did my monthly bill go up?`,
    (c) => `The receipt for ${c.order} has the wrong VAT number on it.`,
  ],
  refund: [
    (c) => `Please refund ${c.amount} for order ${c.order}, the item was never used.`,
    (c) => `I'd like my money back for ${c.order}.`,
    (c) => `I was charged twice (${c.amount}). Please refund the duplicate.`,
    () => `Can I get a refund for last month? We didn't use the service.`,
  ],
  bug: [
    (c) => `${cap(c.product)} keeps crashing when I open the payouts page.`,
    (c) => `Getting a 500 error from ${c.product} on every request since this morning.`,
    (c) => `${cap(c.product)} shows a blank screen after the latest update.`,
    (c) => `Transactions in ${c.product} show the wrong timezone.`,
  ],
  account_access: [
    (c) => `I can't log in to ${c.product}, the 2FA code never arrives.`,
    () => `I'm locked out of my account after too many password attempts.`,
    () => `The password reset link says it's expired every time.`,
    (c) => `My colleague was removed and now I can't access ${c.product} as admin.`,
  ],
  feature_request: [
    (c) => `It would be great if ${c.product} supported exporting reports to CSV.`,
    () => `Any plans to support Apple Pay in more regions?`,
    (c) => `Could you add dark mode to ${c.product}?`,
    () => `Feature idea: let us schedule payouts weekly instead of daily.`,
  ],
  shipping: [
    (c) => `My order ${c.order} (a new reader) still hasn't arrived after two weeks.`,
    (c) => `Tracking for ${c.order} hasn't updated since it left the warehouse.`,
    (c) => `The package for ${c.order} arrived damaged.`,
    () => `Can you ship the replacement terminal to a different address?`,
  ],
  cancellation: [
    () => `Please cancel my subscription at the end of this billing period.`,
    () => `I want to close my Northwind account.`,
    () => `How do I downgrade and stop the plan from renewing?`,
    () => `We're moving to another provider, please terminate our contract.`,
  ],
  other: [
    () => `Do you have an office in Dubai I could visit?`,
    () => `Who should I contact about a partnership?`,
    () => `Is Northwind hiring support staff?`,
  ],
};

// A newer phrasing that never appears in historical traffic, only in later production traffic
// and in a small eval slice: disputes/chargebacks (gold category = refund).
const DISPUTE: ((c: Ctx) => string)[] = [
  (c) => `I've opened a dispute with my bank for ${c.order} because nobody answered me.`,
  (c) => `Starting a chargeback on ${c.amount} unless this is reversed.`,
  (c) => `My card issuer is processing a chargeback for ${c.order}.`,
  (c) => `I disputed the ${c.amount} transaction with my bank, please reverse it on your side.`,
];

const SUBJECTS: Record<(typeof CATEGORIES)[number], readonly string[]> = {
  billing: ["Question about my invoice", "Unexpected charge", "Billing question"],
  refund: ["Refund request", "Money back please", "Duplicate charge"],
  bug: ["Something is broken", "Error in the app", "Bug report"],
  account_access: ["Can't log in", "Locked out", "Access problem"],
  feature_request: ["Feature request", "Suggestion", "Idea"],
  shipping: ["Where is my order?", "Delivery problem", "Shipping"],
  cancellation: ["Cancel my plan", "Close account", "Cancellation"],
  other: ["Quick question", "Hello", "General enquiry"],
};

function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

const CATEGORY_WEIGHTS: [(typeof CATEGORIES)[number], number][] = [
  ["billing", 18], ["refund", 15], ["bug", 18], ["account_access", 14], ["feature_request", 9], ["shipping", 10], ["cancellation", 10], ["other", 6],
];
function weighted<T>(r: Rng, xs: [T, number][]): T {
  const total = xs.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of xs) { if ((x -= w) < 0) return v; }
  return xs[xs.length - 1]![0];
}

function makeRecord(r: Rng, i: number, split: SyntheticRecord["split"], pattern: SyntheticRecord["pattern"]): SyntheticRecord {
  const category = pattern === "dispute" ? "refund" : weighted(r, CATEGORY_WEIGHTS);
  const usesProduct = ["bug", "account_access", "feature_request"].includes(category) ? 0.85 : 0.1;
  let product: TicketLabel["product"] = null;
  let productText = "the dashboard";
  if (chance(r, usesProduct)) {
    product = pick(r, PRODUCTS);
    productText = pick(r, PRODUCT_WORDS[product]);
  }
  if (category === "shipping") product = null;
  const order = `ORD-${String(100000 + Math.floor(r() * 899999))}`;
  const amountNum = Math.round((5 + r() * 995) * 100) / 100;
  const amount = pick(r, [`$${amountNum.toFixed(2)}`, `${amountNum.toFixed(2)} USD`, `USD ${amountNum.toFixed(2)}`]);
  const ctx: Ctx = { order, amount, amountNum, product: productText };

  const coreFn = pattern === "dispute" ? pick(r, DISPUTE) : pick(r, CORE[category]);
  const core = coreFn(ctx);
  // the label must match the text: a product counts only if the sentence actually mentions it
  if (product && !core.toLowerCase().includes(productText.toLowerCase())) product = null;
  if (!product && core.includes("the dashboard")) product = "web_app";

  const priority: TicketLabel["priority"] =
    category === "feature_request" || category === "other"
      ? pick(r, ["low", "low", "medium"] as const)
      : weighted(r, [["low", 15], ["medium", 40], ["high", 28], ["urgent", 17]] as [TicketLabel["priority"], number][]);
  const sentiment: TicketLabel["sentiment"] =
    priority === "urgent" ? pick(r, ["negative", "negative", "neutral"] as const) : weighted(r, [["negative", 35], ["neutral", 45], ["positive", 20]] as [TicketLabel["sentiment"], number][]);

  const first = pick(r, FIRST), last = pick(r, LAST);
  const email = `${first}.${last}${Math.floor(r() * 90 + 10)}@example.com`.toLowerCase();
  const phone = chance(r, 0.25) ? ` You can call me on +971 50 ${Math.floor(100 + r() * 899)} ${Math.floor(1000 + r() * 8999)}.` : "";
  const parts = [
    pick(r, ["Hi,", "Hello team,", "Hey,", "Good morning,", ""]),
    core,
    pick(r, PRIORITY_CUES[priority]),
    pick(r, SENTIMENT_CUES[sentiment]),
  ].filter(Boolean);
  const body = `${parts.join(" ")}${phone}\n${first}`;
  const subject = pattern === "dispute" ? pick(r, ["Dispute", "Chargeback", "Bank dispute"]) : pick(r, SUBJECTS[category]);

  const mentionsOrder = core.includes(order);
  const mentionsAmount = core.includes(amount);
  const gold: TicketLabel = {
    category,
    priority,
    sentiment,
    product,
    order_id: mentionsOrder ? order : null,
    amount: mentionsAmount ? amountNum : null,
  };

  return {
    id: `syn-${split}-${String(i).padStart(5, "0")}`,
    split,
    pattern,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `From: ${first} ${last} <${email}>\nSubject: ${subject}\n\n${body}` },
    ],
    gold,
  };
}

/**
 * history:    1,500 records of past traffic (with 20 dispute-pattern records reserved for the eval slice)
 * production: 120 records of "new" traffic, 40 of them disputes, used to show failures → improvements
 */
export function generateSynthetic(seed = 42, nHistory = 1500, nProduction = 120) {
  const r = mulberry32(seed);
  const history: SyntheticRecord[] = [];
  for (let i = 0; i < nHistory; i++) history.push(makeRecord(r, i, "history", i < 20 ? "dispute" : "standard"));
  const production: SyntheticRecord[] = [];
  for (let i = 0; i < nProduction; i++) production.push(makeRecord(r, i, "production", i % 3 === 0 ? "dispute" : "standard"));
  return { history, production };
}

export const goldToString = (g: TicketLabel) => JSON.stringify(g);
