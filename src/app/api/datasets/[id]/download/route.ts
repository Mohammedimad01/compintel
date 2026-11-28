import { getSessionUser } from "@/lib/auth/session";
import { ensureUserAndOrg } from "@/lib/services/orgs";
import { datasetJsonl } from "@/lib/services/datasets";
import { asUser } from "@/lib/db";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u) return apiError(401, "unauthorized");
  const orgId = await ensureUserAndOrg(u.id, u.email);
  const { id } = await ctx.params;
  const visible = await asUser(u.id, (tx) => tx`select version from datasets where id = ${id}`);
  if (!visible[0]) return apiError(404, "not found");
  return new Response(await datasetJsonl(orgId, id), { headers: { "content-type": "application/jsonl", "content-disposition": `attachment; filename="dataset-v${visible[0].version}.jsonl"` } });
}
