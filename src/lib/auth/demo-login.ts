"use server";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { setDevSession } from "@/lib/auth/session";
import { resolveDemoUser } from "@/lib/services/orgs";

/** Shared demo organisation login (ALLOW_DEV_LOGIN=true only). `next` = where to land afterwards. */
export async function demoLogin(f: FormData) {
  if (!env.allowDevLogin) throw new Error("demo login is disabled (ALLOW_DEV_LOGIN is not true)");
  await setDevSession(await resolveDemoUser());
  const next = String(f.get("next") ?? "/dashboard");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}
