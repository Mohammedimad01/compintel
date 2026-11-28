import { db } from "@/lib/db";
import { generateApiKey, encryptSecret } from "@/lib/crypto";
import { audit } from "./audit";

/** First login: ensure the auth user row (local) and a personal org with membership. */
export async function ensureUserAndOrg(userId: string, email: string) {
  const sql = db();
  const local = await sql<{ exists: boolean }[]>`select exists(select 1 from auth.users where id = ${userId}) as exists`.catch(() => [{ exists: true }]);
  if (!local[0]?.exists) await sql`insert into auth.users (id, email) values (${userId}, ${email}) on conflict do nothing`;
  const m = await sql<{ org_id: string }[]>`select org_id from org_members where user_id = ${userId} order by created_at limit 1`;
  if (m[0]) return m[0].org_id;
  const [org] = await sql<{ id: string }[]>`insert into orgs (name) values (${email.split("@")[0] + "'s org"}) returning id`;
  await sql`insert into org_members (org_id, user_id, role) values (${org!.id}, ${userId}, 'owner')`;
  await audit(org!.id, `user:${userId}`, "org.created", org!.id);
  return org!.id;
}

/**
 * The shared demo user. On Supabase the auth schema is managed by Supabase, so create the user once in the
 * dashboard (Authentication → Users → Add user → demo@compintel.dev); we then use that row. Locally we create it.
 */
export async function resolveDemoUser(email = "demo@compintel.dev", fallbackId = "00000000-0000-4000-8000-00000000d3a0") {
  const sql = db();
  const rows = await sql<{ id: string }[]>`select id from auth.users where lower(email) = lower(${email}) limit 1`;
  if (rows[0]) return { id: rows[0].id, email };
  try {
    await sql`insert into auth.users (id, email) values (${fallbackId}, ${email})`;
    return { id: fallbackId, email };
  } catch {
    throw new Error(`Demo user missing: in Supabase go to Authentication → Users → Add user and create ${email}`);
  }
}

export async function createApiKey(orgId: string, name: string, actor: string, mode: "test" | "live" = "test") {
  const k = generateApiKey(mode);
  await db()`insert into api_keys (org_id, name, prefix, key_hash) values (${orgId}, ${name}, ${k.prefix}, ${k.hash})`;
  await audit(orgId, actor, "api_key.created", k.prefix);
  return k.key; // shown once
}

export async function saveProviderKey(orgId: string, provider: string, key: string, actor: string) {
  await db()`insert into provider_credentials (org_id, provider, encrypted_key) values (${orgId}, ${provider}, ${encryptSecret(key)})
    on conflict (org_id, provider) do update set encrypted_key = excluded.encrypted_key, created_at = now()`;
  await audit(orgId, actor, "provider_key.saved", provider);
}
