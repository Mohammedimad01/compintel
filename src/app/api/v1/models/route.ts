import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey } from "@/lib/services/gateway";
import { apiError } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

/** Minimal OpenAI-compatible model list: the org's tasks' frontier models and promoted owned models. */
export async function GET(req: NextRequest) {
  const key = await authenticateApiKey(req.headers.get("authorization"));
  if (!key) return apiError(401, "Invalid API key", "authentication_error");
  const rows = await db()<{ id: string }[]>`
    select distinct frontier_provider || '/' || frontier_model as id from tasks where org_id = ${key.org_id}
    union select 'owned/' || name from model_versions where org_id = ${key.org_id} and status = 'promoted'`;
  return NextResponse.json({ object: "list", data: rows.map((r) => ({ id: r.id, object: "model", owned_by: "compintel" })) });
}
