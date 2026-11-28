-- Compintel core schema. Every tenant table carries org_id and has RLS enabled.
create extension if not exists pgcrypto;

create schema if not exists private;

-- ───────────────────────── Tenancy ─────────────────────────
create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on public.org_members(user_id);

-- security definer so policies can consult membership without recursive RLS on org_members.
create or replace function private.is_org_member(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = target and m.user_id = (select auth.uid())
  )
$$;
revoke all on function private.is_org_member(uuid) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;

-- ───────────────────────── Keys ─────────────────────────
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null,
  prefix text not null,              -- first chars shown in UI, e.g. oyi_test_ab12
  key_hash text not null unique,     -- sha256(full key), the key itself is never stored
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index on public.api_keys(org_id);

create table public.provider_credentials (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  provider text not null,            -- openai | anthropic | together | fireworks
  encrypted_key text not null,       -- AES-256-GCM, see src/lib/crypto.ts
  created_at timestamptz not null default now(),
  unique (org_id, provider)
);

-- ───────────────────────── Tasks & routing ─────────────────────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  slug text not null,
  name text not null,
  frontier_provider text not null default 'openai',
  frontier_model text not null default 'gpt-5-mini',
  output_schema jsonb,                       -- JSON schema used for fallback validation + graders
  routing_mode text not null default 'frontier'
    check (routing_mode in ('frontier','owned','canary','fallback')),
  canary_percent int not null default 10 check (canary_percent between 0 and 100),
  promoted_model_version_id uuid,
  promotion_threshold numeric not null default 0,   -- min score delta (0..1) to auto-promote
  primary_eval_set_id uuid,
  redaction jsonb not null default '{"enabled":true,"builtin":["email","phone"],"custom":[]}',
  created_at timestamptz not null default now(),
  unique (org_id, slug)
);

-- ───────────────────────── Traces (capture) ─────────────────────────
create table public.traces (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  source text not null default 'gateway' check (source in ('gateway','import','eval','demo')),
  messages jsonb not null,                -- redacted request messages
  output text,                            -- redacted assistant output
  provider text,
  model text,
  model_version_id uuid,
  prompt_tokens int,
  completion_tokens int,
  latency_ms int,
  cost_usd numeric(14,8),
  routing jsonb,                          -- {mode, decision, reason, fallback_from?}
  status text not null default 'ok' check (status in ('ok','error','validation_failed','fallback')),
  error text,
  feedback text check (feedback in ('good','bad')),
  reference_output text,                  -- human-verified label supplied at import (gold)
  corrected_output text,                  -- correction submitted via feedback
  feedback_note text,
  input_hash text not null,
  is_synthetic boolean not null default false,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.traces(org_id, task_id, created_at desc);
create index on public.traces(org_id, input_hash);

-- ───────────────────────── Evals ─────────────────────────
create table public.eval_sets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  name text not null,
  grader jsonb not null,                  -- GraderConfig (src/lib/graders/types.ts)
  created_at timestamptz not null default now()
);

create table public.eval_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  eval_set_id uuid not null references public.eval_sets(id) on delete cascade,
  trace_id uuid references public.traces(id) on delete set null,
  messages jsonb not null,
  gold_output text not null,
  corrected boolean not null default false,
  input_hash text not null,
  unique (eval_set_id, input_hash)
);
create index on public.eval_items(org_id, input_hash);

create table public.eval_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  eval_set_id uuid not null references public.eval_sets(id) on delete cascade,
  label text not null,
  provider text not null,
  model text not null,
  model_version_id uuid,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  n_total int not null default 0,
  n_done int not null default 0,
  n_passed int not null default 0,
  score numeric,                          -- mean grader score 0..1
  cost_usd numeric(14,8) not null default 0,
  cost_per_1k numeric(14,6),
  p50_ms int,
  p95_ms int,
  judge_prompt text,
  is_simulated boolean not null default false,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.eval_results (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  eval_run_id uuid not null references public.eval_runs(id) on delete cascade,
  eval_item_id uuid not null references public.eval_items(id) on delete cascade,
  output text,
  passed boolean not null,
  score numeric not null,
  details jsonb,
  latency_ms int,
  cost_usd numeric(14,8),
  prompt_tokens int,
  completion_tokens int,
  unique (eval_run_id, eval_item_id)
);

-- ───────────────────────── Datasets & registry ─────────────────────────
create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  version int not null,
  filters jsonb not null,
  n_examples int not null,
  n_corrections int not null default 0,
  storage_path text,
  leakage_report jsonb not null,
  created_at timestamptz not null default now(),
  unique (task_id, version)
);

create table public.dataset_examples (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  dataset_id uuid not null references public.datasets(id) on delete cascade,
  trace_id uuid references public.traces(id) on delete set null,
  messages jsonb not null,               -- full conversation incl. assistant target
  input_hash text not null,
  from_correction boolean not null default false
);
create index on public.dataset_examples(dataset_id);

create table public.model_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  name text not null,
  training_provider text not null,
  base_model text not null,
  base_model_license text not null,
  dataset_id uuid references public.datasets(id) on delete set null,
  hyperparams jsonb not null,
  provider_file_id text,
  provider_job_id text,
  provider_model_ref jsonb,               -- e.g. {model_output_name, model_object_id, model_object_name}
  serving_provider text,
  serving_model text,                     -- model id/endpoint string used for inference
  cost_model jsonb,                       -- {"kind":"per_hour","usd_per_hour":5.49,"replicas":1} | per_token
  training_cost_usd numeric(14,6),
  training_tokens bigint,
  status text not null default 'training'
    check (status in ('training','needs_deployment','candidate','promoted','retired','failed')),
  eval_scores jsonb not null default '{}',
  parent_version_id uuid,
  gate jsonb,                             -- {required, compared_to, delta, threshold, decision}
  purpose text not null default 'train' check (purpose in ('train','retrain','new_base')),
  is_simulated boolean not null default false,
  error text,
  created_at timestamptz not null default now()
);

alter table public.tasks
  add constraint tasks_promoted_fk foreign key (promoted_model_version_id)
    references public.model_versions(id) on delete set null,
  add constraint tasks_primary_eval_fk foreign key (primary_eval_set_id)
    references public.eval_sets(id) on delete set null;

-- ───────────────────────── Jobs & audit ─────────────────────────
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  kind text not null check (kind in ('fine_tune','eval_run')),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  payload jsonb not null,
  state jsonb not null default '{}',
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  locked_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.jobs(status, run_after);

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs(id) on delete cascade,
  actor text not null,                    -- user:<uuid> | api_key:<prefix> | system
  action text not null,
  target text,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log(org_id, created_at desc);

-- ───────────────────────── RLS ─────────────────────────
alter table public.orgs enable row level security;
create policy orgs_member_select on public.orgs for select to authenticated
  using ((select private.is_org_member(id)));
create policy orgs_member_update on public.orgs for update to authenticated
  using ((select private.is_org_member(id)));

alter table public.org_members enable row level security;
create policy members_select on public.org_members for select to authenticated
  using ((select private.is_org_member(org_id)));

do $$
declare t text;
begin
  foreach t in array array[
    'api_keys','provider_credentials','tasks','traces','eval_sets','eval_items','eval_runs',
    'eval_results','datasets','dataset_examples','model_versions','jobs','audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select private.is_org_member(org_id))) with check ((select private.is_org_member(org_id)))',
      t || '_org_isolation', t);
  end loop;
end $$;

-- Audit log is append-only for users.
drop policy audit_log_org_isolation on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using ((select private.is_org_member(org_id)));
create policy audit_insert on public.audit_log for insert to authenticated
  with check ((select private.is_org_member(org_id)));

-- Encrypted provider keys are never readable through the user role, only by the server (owner).
drop policy provider_credentials_org_isolation on public.provider_credentials;
create policy provider_credentials_select on public.provider_credentials for select to authenticated
  using ((select private.is_org_member(org_id)));
create policy provider_credentials_insert on public.provider_credentials for insert to authenticated
  with check ((select private.is_org_member(org_id)));
create policy provider_credentials_delete on public.provider_credentials for delete to authenticated
  using ((select private.is_org_member(org_id)));

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- provider_credentials: no column of encrypted_key is selectable by users.
revoke select on public.provider_credentials from authenticated;
grant select (id, org_id, provider, created_at) on public.provider_credentials to authenticated;
