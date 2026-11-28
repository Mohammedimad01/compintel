import { db } from "@/lib/db";

export async function audit(orgId: string, actor: string, action: string, target?: string, meta?: Record<string, unknown>) {
  await db()`insert into audit_log (org_id, actor, action, target, meta) values (${orgId}, ${actor}, ${action}, ${target ?? null}, ${meta ? db().json(meta as never) : null})`;
}
