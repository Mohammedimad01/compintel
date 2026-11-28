import { z } from "zod";
import { db } from "@/lib/db";
import { redactText, RedactionConfig } from "@/lib/redact";
import { audit } from "./audit";

export const FeedbackBody = z.object({
  trace_id: z.string().uuid(),
  rating: z.enum(["good", "bad"]),
  corrected_output: z.string().min(1).max(100_000).optional(),
  note: z.string().max(2000).optional(),
});

export async function recordFeedback(orgId: string, actor: string, f: z.infer<typeof FeedbackBody>) {
  const sql = db();
  const [t] = await sql<{ id: string; redaction: unknown }[]>`
    select tr.id, coalesce(t.redaction, '{}'::jsonb) redaction from traces tr left join tasks t on t.id = tr.task_id
    where tr.id = ${f.trace_id} and tr.org_id = ${orgId}`;
  if (!t) return null;
  const cfg = RedactionConfig.parse(t.redaction ?? {});
  const corrected = f.corrected_output ? redactText(f.corrected_output, cfg) : null;
  await sql`update traces set feedback = ${f.rating}, corrected_output = coalesce(${corrected}, corrected_output), feedback_note = ${f.note ?? null}
    where id = ${f.trace_id} and org_id = ${orgId}`;
  await audit(orgId, actor, "trace.feedback", f.trace_id, { rating: f.rating, corrected: Boolean(corrected) });
  return { trace_id: f.trace_id, rating: f.rating, corrected: Boolean(corrected) };
}

/** Failure inbox: failed validations, fallbacks, and negative feedback. */
export async function failureInbox(orgId: string, taskId?: string, limit = 200) {
  return db()<{ id: string; task_id: string | null; status: string; feedback: string | null; output: string | null; corrected_output: string | null; reference_output: string | null; model: string | null; model_version_id: string | null; routing: Record<string, unknown> | null; error: string | null; messages: { role: string; content: string }[]; created_at: Date; in_dataset: boolean }[]>`
    select t.id, t.task_id, t.status, t.feedback, t.output, t.corrected_output, t.reference_output, t.model, t.model_version_id, t.routing, t.error, t.messages, t.created_at,
      exists (select 1 from dataset_examples d where d.trace_id = t.id and d.from_correction) in_dataset
    from traces t
    where t.org_id = ${orgId} ${taskId ? db()`and t.task_id = ${taskId}` : db()``}
      and (t.status in ('validation_failed','fallback') or t.feedback = 'bad')
    order by t.created_at desc limit ${limit}`;
}
