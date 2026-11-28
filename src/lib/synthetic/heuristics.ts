/**
 * SIMULATION ONLY. Rule-based extractors that stand in for models when no provider key is set
 * (CI, offline demo). Their scores are computed for real, but they are not LLM results.
 */
import type { TicketLabel } from "./tickets";

const has = (t: string, ws: string[]) => ws.some((w) => t.includes(w));

export function extractOrder(t: string) { return t.match(/ORD-\d{6}/)?.[0] ?? null; }
export function extractAmount(t: string) {
  const m = t.match(/(?:\$|USD )(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?) USD/);
  return m ? Number(m[1] ?? m[2]) : null;
}

export function ticketBody(userContent: string) {
  const i = userContent.indexOf("\n\n");
  return i >= 0 ? userContent.slice(i + 2) : userContent;
}

/** strength "strong" ≈ a capable frontier model; "weak" ≈ an untuned small model following the prompt loosely. */
export function heuristicTriage(userContent: string, strength: "strong" | "weak"): TicketLabel {
  const full = userContent.toLowerCase();
  const t = ticketBody(userContent).toLowerCase();
  const strong = strength === "strong";
  let category: TicketLabel["category"] = "other";
  if (has(t, ["refund", "money back"]) || (strong && has(t, ["chargeback", "dispute", "reverse"]))) category = "refund";
  else if (has(t, ["cancel", "close my", "terminate"]) || (strong && has(t, ["downgrade", "stop the plan"]))) category = "cancellation";
  else if (has(t, ["log in", "locked out", "password"]) || (strong && has(t, ["access", "2fa"]))) category = "account_access";
  else if (has(t, ["invoice", "charged", "bill", "fee"]) || (strong && has(t, ["receipt", "vat", "charge", "plan am i"]))) category = "billing";
  else if (has(t, ["arrived", "tracking", "ship"]) || (strong && has(t, ["package", "warehouse"]))) category = "shipping";
  else if (has(t, ["crash", "error", "bug"]) || (strong && has(t, ["blank screen", "wrong timezone", "500"]))) category = "bug";
  else if (has(t, ["feature", "would be great", "could you add"]) || (strong && has(t, ["any plans", "let us schedule", "idea"]))) category = "feature_request";
  if (!strong && full.includes("subject: refund")) category = "refund";

  let priority: TicketLabel["priority"] = "medium";
  if (has(t, ["production is down", "urgent", "blocked", "every minute"]) || (strong && has(t, ["can't pay at checkout"]))) priority = "urgent";
  else if (has(t, ["prioritise", "deadline"]) || (strong && has(t, ["several of our staff", "quite important"]))) priority = "high";
  else if (has(t, ["no rush", "low priority"]) || (strong && has(t, ["whenever convenient", "not important"]))) priority = "low";

  let sentiment: TicketLabel["sentiment"] = "neutral";
  if (has(t, ["frustrated", "unacceptable", "disappointed"]) || (strong && has(t, ["fed up"]))) sentiment = "negative";
  else if (has(t, ["love", "great"]) && !t.includes("would be great") || (strong && has(t, ["big fan", "thanks so much"]))) sentiment = "positive";

  let product: TicketLabel["product"] = null;
  if (has(t, ["ios app", "android app", "mobile app", "app on my phone"])) product = "mobile_app";
  else if (has(t, ["api", "webhook", "sdk"])) product = "api";
  else if (has(t, ["card reader", "terminal", "device", "tap-to-pay"]) && category !== "shipping") product = strong ? "hardware" : null;
  else if (has(t, ["dashboard", "website", "portal"])) product = "web_app";
  if (strong && category === "shipping") product = null;

  return { category, priority, sentiment, product, order_id: extractOrder(userContent), amount: strong ? extractAmount(ticketBody(userContent)) : null };
}
