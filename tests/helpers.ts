import postgres from "postgres";
import { migrate } from "../scripts/migrate";
import { db } from "@/lib/db";

/** Recreate the test database from migrations (real Postgres, real RLS). */
export async function freshDb() {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  const admin = new URL(url); admin.pathname = "/postgres";
  try { await db().end({ timeout: 1 }); } catch { /* not open */ }
  (globalThis as { __oyiSql?: unknown }).__oyiSql = undefined;
  const a = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  await a.unsafe(`drop database if exists ${name} with (force)`);
  await a.unsafe(`create database ${name}`);
  await a.end();
  await migrate(url.toString(), { quiet: true });
}

export async function makeUser(email: string) {
  const { ensureUserAndOrg } = await import("@/lib/services/orgs");
  const id = crypto.randomUUID();
  const orgId = await ensureUserAndOrg(id, email);
  return { userId: id, orgId };
}
