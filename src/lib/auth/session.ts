import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { sign, unsign } from "@/lib/crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { ensureUserAndOrg } from "@/lib/services/orgs";

export const DEV_COOKIE = "oyi_dev_session";
export const DEMO_USER = { id: "00000000-0000-4000-8000-00000000d3a0", email: "demo@compintel.dev" };

export type SessionUser = { id: string; email: string };

export async function getSessionUser(): Promise<SessionUser | null> {
  if (env.supabaseAuthEnabled) {
    const sb = await supabaseServer();
    // getClaims() verifies the JWT signature; never trust getSession() on the server.
    const { data } = await sb.auth.getClaims();
    const c = data?.claims;
    if (c?.sub) return { id: c.sub, email: String(c.email ?? "") };
  }
  if (env.allowDevLogin) {
    const raw = (await cookies()).get(DEV_COOKIE)?.value;
    const v = raw ? unsign(raw) : null;
    if (v) { const [id, email] = v.split("|"); if (id && email) return { id, email }; }
  }
  return null;
}

export async function requireUser() {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  const orgId = await ensureUserAndOrg(u.id, u.email);
  return { ...u, orgId };
}

export async function setDevSession(u: SessionUser) {
  (await cookies()).set(DEV_COOKIE, sign(`${u.id}|${u.email}`), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7 });
}
export async function clearDevSession() { (await cookies()).delete(DEV_COOKIE); }
