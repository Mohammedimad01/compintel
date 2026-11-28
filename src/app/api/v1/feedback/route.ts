import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey } from "@/lib/services/gateway";
import { FeedbackBody, recordFeedback } from "@/lib/services/feedback";
import { apiError, handleApiError } from "@/lib/http";

export const runtime = "nodejs";

/** POST { trace_id, rating: "good"|"bad", corrected_output?, note? }. trace_id is returned in the x-oyi-trace-id header. */
export async function POST(req: NextRequest) {
  const key = await authenticateApiKey(req.headers.get("authorization"));
  if (!key) return apiError(401, "Invalid API key", "authentication_error");
  const parsed = FeedbackBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  try {
    const r = await recordFeedback(key.org_id, `api_key:${key.prefix}`, parsed.data);
    if (!r) return apiError(404, "trace not found", "not_found");
    return NextResponse.json(r);
  } catch (e) { return handleApiError(e); }
}
