/** Row Level Security: one organisation can never see or change another's data. */
import { beforeAll, describe, expect, it } from "vitest";
import { freshDb, makeUser } from "../helpers";
import { asUser, db } from "@/lib/db";
import { resolveTask } from "@/lib/services/gateway";
import { insertTrace } from "@/lib/services/traces";
import { createApiKey, saveProviderKey } from "@/lib/services/orgs";

const TENANT_TABLES = ["api_keys", "provider_credentials", "tasks", "traces", "eval_sets", "eval_items", "eval_runs", "eval_results", "datasets", "dataset_examples", "model_versions", "jobs", "audit_log"];

describe("RLS tenant isolation", () => {
  let a: { userId: string; orgId: string }, b: { userId: string; orgId: string };
  let traceB: string;

  beforeAll(async () => {
    await freshDb();
    a = await makeUser("a@example.com");
    b = await makeUser("b@example.com");
    for (const u of [a, b]) {
      const task = await resolveTask(u.orgId, "t", { provider: "mock", model: "frontier-sim" });
      const id = await insertTrace({ orgId: u.orgId, task, source: "gateway", messages: [{ role: "user", content: `secret of ${u.orgId}` }], output: "x", provider: "mock", model: "m" });
      if (u === b) traceB = id;
      await createApiKey(u.orgId, "k", "test");
      await saveProviderKey(u.orgId, "openai", "sk-test-123", "test");
      const [es] = await db()<{ id: string }[]>`insert into eval_sets (org_id, task_id, name, grader) values (${u.orgId}, ${task.id}, 'e', '{"type":"exact"}') returning id`;
      await db()`insert into eval_items (org_id, eval_set_id, messages, gold_output, input_hash) values (${u.orgId}, ${es!.id}, '[]', 'x', 'h')`;
    }
  });

  it("every tenant table has RLS enabled", async () => {
    const rows = await db()<{ relname: string; relrowsecurity: boolean }[]>`
      select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> '_migrations'`;
    for (const r of rows) expect(r.relrowsecurity, r.relname).toBe(true);
  });

  it("user A sees only org A rows in every table", async () => {
    for (const t of TENANT_TABLES) {
      const rows = await asUser(a.userId, (tx) => tx.unsafe(`select org_id from public.${t}`));
      for (const r of rows as unknown as { org_id: string }[]) expect(r.org_id, t).toBe(a.orgId);
    }
    const orgs = await asUser(a.userId, (tx) => tx`select id from orgs`);
    expect(orgs.map((o) => o.id)).toEqual([a.orgId]);
  });

  it("user A cannot read, update or delete org B's trace", async () => {
    const read = await asUser(a.userId, (tx) => tx`select * from traces where id = ${traceB}`);
    expect(read.length).toBe(0);
    const upd = await asUser(a.userId, (tx) => tx`update traces set output = 'pwned' where id = ${traceB} returning id`);
    expect(upd.length).toBe(0);
    const del = await asUser(a.userId, (tx) => tx`delete from traces where id = ${traceB} returning id`);
    expect(del.length).toBe(0);
    const [still] = await db()<{ output: string }[]>`select output from traces where id = ${traceB}`;
    expect(still!.output).toBe("x");
  });

  it("user A cannot insert rows into org B", async () => {
    await expect(asUser(a.userId, (tx) => tx`insert into tasks (org_id, slug, name) values (${b.orgId}, 'evil', 'evil')`)).rejects.toThrow(/row-level security/);
  });

  it("encrypted provider keys are not readable through the user role", async () => {
    await expect(asUser(a.userId, (tx) => tx`select encrypted_key from provider_credentials`)).rejects.toThrow(/permission denied/);
    const rows = await asUser(a.userId, (tx) => tx`select provider from provider_credentials`);
    expect(rows.length).toBe(1);
  });

  it("anonymous requests see nothing", async () => {
    await expect(db().begin(async (tx) => { await tx`set local role anon`; return tx`select 1 from traces`; })).rejects.toThrow(/permission denied/);
  });
});
