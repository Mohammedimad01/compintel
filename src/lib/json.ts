/** Lenient JSON extraction for model outputs: strips ```json fences, then takes the outermost {...}. */
export function extractJson(text: string | null | undefined): { ok: true; value: unknown } | { ok: false; error: string } {
  if (text == null) return { ok: false, error: "empty output" };
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1]!.trim();
  try {
    return { ok: true, value: JSON.parse(t) };
  } catch {
    const s = t.indexOf("{"), e = t.lastIndexOf("}");
    if (s >= 0 && e > s) {
      try { return { ok: true, value: JSON.parse(t.slice(s, e + 1)) }; } catch { /* fallthrough */ }
    }
    return { ok: false, error: "output is not valid JSON" };
  }
}

/** Strict: the whole output must be JSON (used for routing fallback validation). */
export function parseStrictJson(text: string | null | undefined): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!text) return { ok: false, error: "empty output" };
  try { return { ok: true, value: JSON.parse(text.trim()) }; } catch { return { ok: false, error: "output is not valid JSON" }; }
}

export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}
