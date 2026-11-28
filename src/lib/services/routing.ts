import type { Task } from "@/lib/types";
import { extractJson } from "@/lib/json";
import { validateSchema } from "@/lib/schema";

export type RouteDecision = { target: "frontier" | "owned"; mode: Task["routing_mode"]; reason: string; roll?: number };

/** Pure routing policy. `roll` ∈ [0,100) is injected for testability. */
export function decideRoute(task: Pick<Task, "routing_mode" | "canary_percent" | "promoted_model_version_id">, roll: number): RouteDecision {
  const mode = task.routing_mode;
  if (!task.promoted_model_version_id) return { target: "frontier", mode, reason: "no promoted owned model" };
  switch (mode) {
    case "frontier": return { target: "frontier", mode, reason: "routing mode: frontier" };
    case "owned": return { target: "owned", mode, reason: "routing mode: always owned" };
    case "fallback": return { target: "owned", mode, reason: "routing mode: owned with frontier fallback" };
    case "canary": {
      const owned = roll < task.canary_percent;
      return { target: owned ? "owned" : "frontier", mode, reason: `canary ${task.canary_percent}% (roll ${roll.toFixed(1)})`, roll };
    }
  }
}

/** Output validation used by the fallback router and the failure inbox. */
export function validateOutput(output: string, schema: Record<string, unknown> | null): { ok: boolean; error?: string } {
  if (!schema) return { ok: true };
  const p = extractJson(output);
  if (!p.ok) return { ok: false, error: p.error };
  const v = validateSchema(schema, p.value);
  return v.valid ? { ok: true } : { ok: false, error: `schema: ${v.errors.slice(0, 3).join("; ")}` };
}
