import { z } from "zod";

export const RedactionConfig = z.object({
  enabled: z.boolean().default(true),
  builtin: z.array(z.enum(["email", "phone", "credit_card", "iban"])).default(["email", "phone"]),
  custom: z.array(z.object({ name: z.string().min(1), pattern: z.string().min(1), flags: z.string().optional() })).default([]),
});
export type RedactionConfig = z.infer<typeof RedactionConfig>;

const BUILTIN: Record<string, RegExp> = {
  email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  // digit runs with separators; the replacer only redacts 8–15 digits (phone-length), so years/amounts survive
  phone: /(?<![\w.$-])\+?\(?\d[\d\s().-]{6,}\d(?![\w.])/g,
  credit_card: /\b(?:\d[ -]?){13,16}\b/g,
  iban: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g,
};

export function redactText(text: string, cfg: RedactionConfig): string {
  if (!cfg.enabled || !text) return text;
  let out = text;
  for (const name of cfg.builtin) {
    const re = BUILTIN[name];
    if (!re) continue;
    out = name === "phone"
      ? out.replace(re, (m) => { const d = m.replace(/\D/g, "").length; return d >= 8 && d <= 15 ? "[REDACTED_PHONE]" : m; })
      : out.replace(re, `[REDACTED_${name.toUpperCase()}]`);
  }
  for (const c of cfg.custom) {
    try {
      const flags = c.flags?.includes("g") ? c.flags : `${c.flags ?? ""}g`;
      out = out.replace(new RegExp(c.pattern, flags), `[REDACTED_${c.name.toUpperCase()}]`);
    } catch {
      /* invalid custom regex is rejected at save time; ignore defensively */
    }
  }
  return out;
}

export type ChatMessage = { role: "system" | "user" | "assistant" | "tool" | "developer"; content: string };

export function redactMessages(messages: ChatMessage[], cfg: RedactionConfig): ChatMessage[] {
  return messages.map((m) => ({ ...m, content: redactText(m.content, cfg) }));
}
