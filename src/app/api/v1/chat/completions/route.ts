import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, ChatBody, handleChatCompletion } from "@/lib/services/gateway";
import { apiError, handleApiError } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

/** OpenAI-compatible: point your SDK's baseURL at https://<app>/api/v1 and use an oyi_ key. */
export async function POST(req: NextRequest) {
  const key = await authenticateApiKey(req.headers.get("authorization"));
  if (!key) return apiError(401, "Invalid API key. Use `Authorization: Bearer oyi_test_...`.", "authentication_error");
  let body: unknown;
  try { body = await req.json(); } catch { return apiError(400, "body must be JSON"); }
  const parsed = ChatBody.safeParse(body);
  if (!parsed.success) return apiError(400, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  try {
    const r = await handleChatCompletion({ orgId: key.org_id, apiKeyPrefix: key.prefix, body: parsed.data, taskSlug: req.headers.get("x-oyi-task") });
    if (r.kind === "json") return NextResponse.json(r.body, { headers: r.headers });
    return new Response(r.stream, { headers: { ...r.headers, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
  } catch (e) {
    return handleApiError(e);
  }
}
