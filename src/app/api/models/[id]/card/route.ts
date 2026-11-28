import { getSessionUser } from "@/lib/auth/session";
import { ensureUserAndOrg } from "@/lib/services/orgs";
import { modelCard } from "@/lib/services/model-card";
import { asUser } from "@/lib/db";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return apiError(401, "unauthorized");
  const orgId = await ensureUserAndOrg(u.id, u.email);
  const { id } = await ctx.params;
  const visible = await asUser(u.id, (tx) => tx`select name from model_versions where id = ${id}`);
  if (!visible[0]) return apiError(404, "not found");
  const md = await modelCard(orgId, id);
  return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${visible[0].name}-MODEL_CARD.md"` } });
}
