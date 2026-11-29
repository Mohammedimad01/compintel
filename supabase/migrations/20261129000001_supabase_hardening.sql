-- Hardening for hosted Supabase, safe to run on plain Postgres (local/CI) too.
--
-- 1. The app never uses the Data API (PostgREST) for tables: all reads go through a direct Postgres connection,
--    with dashboard reads run as role `authenticated` + RLS (see DECISIONS D13). Supabase's default privileges grant
--    every new public table to `anon`, so revoke that: anonymous visitors get nothing, even if a policy is later
--    written too broadly.
-- 2. `public._migrations` (created by scripts/migrate.ts) is a plain bookkeeping table with no RLS. In an exposed
--    schema that would be readable and writable through the Data API, so enable RLS with no policies and revoke it
--    from the API roles. The owner connection used by migrate.ts is unaffected.
-- 3. The four storage buckets the app writes to, private. Objects are only accessed server-side with the secret
--    (service role) key, so no storage.objects policies are needed and none are granted to anon/authenticated.

create table if not exists public._migrations (name text primary key, applied_at timestamptz default now());
alter table public._migrations enable row level security;
revoke all on public._migrations from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
    execute 'revoke all on all functions in schema public from anon';
    execute 'alter default privileges in schema public revoke all on tables from anon';
    execute 'alter default privileges in schema public revoke all on sequences from anon';
    execute 'alter default privileges in schema public revoke all on functions from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public._migrations from authenticated';
  end if;
  -- storage.buckets exists on Supabase only
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public)
    values ('datasets', 'datasets', false), ('eval-results', 'eval-results', false),
           ('exports', 'exports', false), ('models', 'models', false)
    on conflict (id) do update set public = false;
  end if;
end $$;
