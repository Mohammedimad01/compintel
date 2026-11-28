import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { timingSafeEqualStr } from "@/lib/crypto";
import { tick } from "@/lib/services/jobs";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET` (vercel.com/docs/cron-jobs/manage-cron-jobs). */
async function handler(req: NextRequest) {
  const secret = env.cronSecret;
  if (!secret || !timingSafeEqualStr(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const report = await tick({ budgetMs: 45_000 });
  return NextResponse.json({ processed: report.length, report });
}
export const GET = handler;
export const POST = handler;
