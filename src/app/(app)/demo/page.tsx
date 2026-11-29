import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { env } from "@/lib/env";
import { DEMO_STEPS, loadRecordings } from "@/lib/services/demo";
import { demoStepAction, resetDemoAction } from "../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { ms, pct, usd } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function Demo() {
  const u = await requireUser();
  const { msgs, task, runs } = await asUser(u.id, async (tx) => {
    const msgs = await tx<{ action: string; meta: { step: string; msg: string } }[]>`select action, meta from audit_log where action in ('demo.message', 'demo.error')
      and created_at > coalesce((select max(created_at) from audit_log where action = 'demo.reset'), '-infinity'::timestamptz) order by created_at`;
    const [task] = await tx<{ id: string; primary_eval_set_id: string | null; promoted_model_version_id: string | null }[]>`select id, primary_eval_set_id, promoted_model_version_id from tasks where slug = 'support-triage'`;
    const runs = task?.primary_eval_set_id ? await tx<{ label: string; score: number | null; cost_per_1k: number | null; p50_ms: number | null; status: string; model_version_id: string | null; n_passed: number; n_total: number; is_simulated: boolean }[]>`
      select label, score::float8, cost_per_1k::float8, p50_ms, status, model_version_id, n_passed, n_total, is_simulated from eval_runs where eval_set_id = ${task.primary_eval_set_id} order by created_at` : [];
    return { msgs, task, runs };
  });
  const done = new Map<string, string>(), failed = new Map<string, string>();
  for (const m of msgs) {
    if (m.action === "demo.message") { done.set(m.meta.step, m.meta.msg); failed.delete(m.meta.step); }
    else failed.set(m.meta.step, m.meta.msg);
  }
  const live = process.env.DEMO_LIVE === "true" && !env.demoOffline;
  const rec = loadRecordings();
  return (
    <>
      <PageHeader
        title="Demo story"
        description="Seven clicks, about three minutes. Each step calls the same services as the product. Data is synthetic support tickets, and every simulated number is labelled."
        action={<form action={resetDemoAction}><Submit variant="outline" confirm="Delete all demo data in this org?">Reset demo</Submit></form>}
      />
      <div className="mb-6 flex flex-wrap gap-2">
        <Badge tone="warn">Data: SYNTHETIC (1,500 history + 120 production tickets)</Badge>
        <Badge tone={live ? "accent" : "warn"}>{live ? "Providers: LIVE (real API calls)" : "Providers: SIMULATED (offline: rule-based frontier stand-in, Naive Bayes 'fine-tune')"}</Badge>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {DEMO_STEPS.map((s, i) => {
            const prevDone = i === 0 || done.has(DEMO_STEPS[i - 1]!.id);
            return (
              <Card key={s.id}>
                <CardBody className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{s.title}</div>
                    <p className="mt-1 text-sm text-[var(--color-muted)]">{s.blurb}</p>
                    {done.has(s.id) && <p className="mt-2 text-sm text-[var(--color-good)]">✓ {done.get(s.id)}</p>}
                    {failed.has(s.id) && <p className="mt-2 text-sm text-[var(--color-bad)]">Didn&apos;t finish: {failed.get(s.id)}. Wait for running jobs (top right), then run it again.</p>}
                  </div>
                  <form action={demoStepAction}>
                    <input type="hidden" name="step" value={s.id} />
                    <Submit variant={done.has(s.id) ? "outline" : prevDone ? "accent" : "outline"} size="sm">{done.has(s.id) ? "Run again" : "Run"}</Submit>
                  </form>
                </CardBody>
              </Card>
            );
          })}
          <Card>
            <CardBody className="text-sm">
              <div className="font-medium">8 · Own it</div>
              <p className="mt-1 text-[var(--color-muted)]">Open the promoted model in the <Link className="underline" href="/models">registry</Link> → <em>Export weights</em> and <em>Model card</em>.</p>
            </CardBody>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Scoreboard" description="Primary eval set. Pass = every field correct; field acc. = mean per-field accuracy." action={task && <Link className="text-xs underline" href={`/tasks/${task.id}`}>task →</Link>} />
            <Table>
              <thead><tr><Th>Model</Th><Th className="text-right">Pass</Th><Th className="text-right">Field acc.</Th><Th className="text-right">$/1k</Th></tr></thead>
              <tbody>
                {runs.map((r, i) => (
                  <tr key={i}>
                    <Td className="text-xs">{r.label}{r.model_version_id === task?.promoted_model_version_id && r.model_version_id && <Badge tone="accent" className="ml-1">promoted</Badge>}{r.status !== "succeeded" && <Badge className="ml-1">{r.status}</Badge>}</Td>
                    <Td className="num text-right font-semibold">{r.n_total ? pct(r.n_passed / r.n_total) : "–"}</Td>
                    <Td className="num text-right">{pct(r.score)}</Td>
                    <Td className="num whitespace-nowrap text-right">{r.cost_per_1k == null ? "self-hosted" : usd(r.cost_per_1k, 3)}</Td>
                  </tr>
                ))}
                {!runs.length && <tr><Td colSpan={4} className="text-[var(--color-muted)]">Run steps 1–2.</Td></tr>}
              </tbody>
            </Table>
            {!live && <CardBody className="text-xs text-[var(--color-muted)]">Simulated scores are real computations of stand-in models on the synthetic eval. Latency of a simulation is not meaningful, so it isn't shown. Costs use the price of the model being stood in for (token counts are estimated).</CardBody>}
          </Card>
          <Card>
            <CardHeader title="Recorded real run (M0)" description={rec ? `Recorded ${rec.recorded_at}` : "Not recorded yet"} />
            {rec ? (
              <Table>
                <thead><tr><Th>Model</Th><Th className="text-right">Pass rate</Th><Th className="text-right">$/1k</Th><Th className="text-right">p50 / p95</Th></tr></thead>
                <tbody>{rec.runs.map((r, i) => <tr key={i}><Td className="text-xs">{r.label}</Td><Td className="num text-right">{pct(r.score)}</Td><Td className="num text-right">{r.cost_per_1k == null ? "self-hosted" : usd(r.cost_per_1k, 3)}</Td><Td className="num text-right">{ms(r.p50_ms)} / {ms(r.p95_ms)}</Td></tr>)}</tbody>
              </Table>
            ) : null}
            {rec ? (
              <CardBody className="space-y-1 text-xs text-[var(--color-muted)]">
                <p>Real models, real runs, 300 held-out synthetic tickets, one grader. Train and eval come from the same synthetic generator, so the owned model&apos;s score is a best case; real tickets will score lower.</p>
                <p>Flash-Lite is Google&apos;s low-cost tier, not a frontier model. Self-hosted latency is batch-of-16 wall time on a free T4, not comparable to an API round-trip. Details: docs/M0_RESULTS.md.</p>
              </CardBody>
            ) : (
              <CardBody className="text-sm text-[var(--color-muted)]">Run <code>npm run m0</code> with TOGETHER_API_KEY and OPENAI_API_KEY to record the real frontier vs fine-tuned comparison. It appears here and in offline mode.</CardBody>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
