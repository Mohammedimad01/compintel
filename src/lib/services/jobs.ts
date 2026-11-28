import { db } from "@/lib/db";
import { advanceEvalRun } from "./evals";
import { advanceFineTune, runGate } from "./training";
import type { Job } from "@/lib/types";

const MAX_ATTEMPTS = 8;

/** Claim and advance due jobs. Safe to call concurrently (row locks + lease). */
export async function tick(opts: { orgId?: string; budgetMs?: number; maxJobs?: number } = {}) {
  const sql = db();
  const deadline = Date.now() + (opts.budgetMs ?? 20_000);
  const report: { id: string; kind: string; result: string }[] = [];
  while (Date.now() < deadline && report.length < (opts.maxJobs ?? 50)) {
    const claimed = await sql<Job[]>`
      update jobs set locked_until = now() + interval '60 seconds', attempts = attempts + 1, status = 'running', updated_at = now()
      where id = (
        select id from jobs
        where status in ('queued','running') and run_after <= now() and (locked_until is null or locked_until < now())
          ${opts.orgId ? sql`and org_id = ${opts.orgId}` : sql``}
        order by created_at limit 1 for update skip locked)
      returning *`;
    const job = claimed[0];
    if (!job) break;
    try {
      const done = job.kind === "eval_run" ? await advanceEvalRun(job) : await advanceFineTune(job);
      if (done) {
        await sql`update jobs set status = 'succeeded', locked_until = null, updated_at = now() where id = ${job.id}`;
        if (job.kind === "eval_run" && job.payload.gate_model_version_id) await runGate(job.org_id, job.payload.gate_model_version_id as string);
        report.push({ id: job.id, kind: job.kind, result: "succeeded" });
      } else {
        // real fine-tunes are polled every 30s; eval chunks and simulated jobs continue immediately
        const [mv] = job.kind === "fine_tune" ? await sql<{ training_provider: string }[]>`select training_provider from model_versions where id = ${job.payload.model_version_id as string}` : [];
        const delay = mv && mv.training_provider !== "mock" ? 30 : 0;
        await sql`update jobs set locked_until = null, attempts = 0, run_after = now() + ${delay} * interval '1 second', updated_at = now() where id = ${job.id}`;
        report.push({ id: job.id, kind: job.kind, result: "progressed" });
        if (delay > 0) continue;
      }
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      const failed = job.attempts >= MAX_ATTEMPTS || /rejected|not found|unknown/.test(msg);
      await sql`update jobs set status = ${failed ? "failed" : "running"}, error = ${msg}, locked_until = null,
        run_after = now() + ${Math.min(300, 2 ** job.attempts)} * interval '1 second', updated_at = now() where id = ${job.id}`;
      if (failed && job.kind === "eval_run") await sql`update eval_runs set status = 'failed', error = ${msg} where id = ${job.payload.eval_run_id as string}`;
      if (failed && job.kind === "fine_tune") await sql`update model_versions set status = 'failed', error = ${msg} where id = ${job.payload.model_version_id as string} and status = 'training'`;
      report.push({ id: job.id, kind: job.kind, result: `error: ${msg}` });
    }
  }
  return report;
}

/** Drain until nothing is immediately runnable (tests, seed, local worker). */
export async function drain(orgId?: string, maxRounds = 200) {
  for (let i = 0; i < maxRounds; i++) {
    const r = await tick({ orgId, budgetMs: 60_000 });
    if (!r.length) return;
  }
}
