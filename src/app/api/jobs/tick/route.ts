import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { ensureUserAndOrg } from "@/lib/services/orgs";
import { tick } from "@/lib/services/jobs";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Dashboard-driven ticks (Vercel Hobby cron runs once a day). Scoped to the caller's org. */
export async function POST() {
  const u = await getSessionUser();
  if (!u) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const orgId = await ensureUserAndOrg(u.id, u.email);
  const report = await tick({ orgId, budgetMs: 20_000 });
  const [row] = await db()<{ active: number }[]>`select count(*)::int active from jobs where org_id = ${orgId} and status in ('queued','running')`;
  const active = row?.active ?? 0;
  return NextResponse.json({ processed: report.length, active, report: report.map((r) => ({ kind: r.kind, result: r.result })) });
}
