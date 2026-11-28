import { type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { ensureUserAndOrg } from "@/lib/services/orgs";
import { asUser } from "@/lib/db";
import { getTrainingProvider } from "@/lib/providers/registry";
import { audit } from "@/lib/services/audit";
import { handleApiError, apiError } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Ownership: stream the adapter (or merged) weights from the training provider. The provider key never leaves the server. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return apiError(401, "unauthorized");
  const orgId = await ensureUserAndOrg(u.id, u.email);
  const { id } = await ctx.params;
  const kind = req.nextUrl.searchParams.get("kind") === "merged" ? "merged" : "adapter";
  const rows = await asUser(u.id, (tx) => tx<{ training_provider: string; provider_job_id: string | null; org_id: string }[]>`select training_provider, provider_job_id, org_id from model_versions where id = ${id}`);
  const mv = rows[0];
  if (!mv?.provider_job_id) return apiError(404, "model not found or not trained");
  try {
    const tp = await getTrainingProvider(orgId, mv.training_provider);
    const w = await tp.downloadWeights(mv.provider_job_id, kind);
    await audit(orgId, `user:${u.id}`, "model.exported", id, { kind });
    return new Response(w.body as BodyInit, { headers: { "content-type": w.contentType, "content-disposition": `attachment; filename="${w.fileName}"` } });
  } catch (e) { return handleApiError(e); }
}
