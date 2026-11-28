/**
 * Applies SQL migrations in supabase/migrations in order, tracking them in public._migrations.
 * On a plain Postgres (local/CI) it first applies supabase/local/00_auth_stub.sql.
 * On Supabase you can use this script or `supabase db push`; both apply the same files.
 */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

export async function migrate(url: string, { quiet = false } = {}) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ exists: boolean }[]>`
      select exists(select 1 from information_schema.schemata where schema_name = 'auth') as exists`;
    if (!row?.exists) {
      await sql.unsafe(fs.readFileSync(path.join("supabase", "local", "00_auth_stub.sql"), "utf8"));
      if (!quiet) console.log("applied local auth stub");
    }
    await sql`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`;
    const dir = path.join("supabase", "migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const done = new Set((await sql<{ name: string }[]>`select name from public._migrations`).map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      await sql.begin(async (tx) => {
        await tx.unsafe(fs.readFileSync(path.join(dir, f), "utf8"));
        await tx`insert into public._migrations (name) values (${f})`;
      });
      if (!quiet) console.log("applied", f);
    }
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  for (const line of fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").split("\n") : []) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
  const url = process.argv[2] ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL not set");
  migrate(url).then(() => console.log("migrations up to date"));
}
