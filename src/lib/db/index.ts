import postgres from "postgres";
import { env } from "@/lib/env";

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;

const g = globalThis as unknown as { __oyiSql?: Sql };

/** Owner connection. Bypasses RLS, so every query MUST filter by org_id explicitly. */
export function db(): Sql {
  if (!g.__oyiSql) {
    g.__oyiSql = postgres(env.databaseUrl, {
      max: Number(process.env.DB_POOL_MAX ?? 5),
      prepare: false, // required for Supabase's transaction pooler
      onnotice: () => {},
      types: { numeric: { to: 1700, from: [1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) } },
    }) as unknown as Sql;
  }
  return g.__oyiSql;
}

/** Replace the connection (tests). */
export function setDb(sql: Sql) { g.__oyiSql = sql; }

/**
 * Runs fn as the signed-in user with Row Level Security enforced: the same mechanism PostgREST uses
 * (role `authenticated` + request.jwt.claims). Use this for every dashboard read/write.
 */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  }) as Promise<T>;
}
