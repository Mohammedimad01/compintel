import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { findBaseModel } from "@/lib/models/catalog";
import { promoteAction, retireAction, setEndpointAction } from "../../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Code, Input, Label, PageHeader, SimBadge, Table, Td, Th, buttonVariants } from "@/components/ui";
import { int, ms, pct, usd } from "@/lib/utils";
import type { ModelVersion } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ModelPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const d = await asUser(u.id, async (tx) => {
    const [m] = await tx<(ModelVersion & { task_name: string; promoted_id: string | null; dataset_version: number | null })[]>`
      select m.*, t.name task_name, t.promoted_model_version_id promoted_id, d.version dataset_version
      from model_versions m join tasks t on t.id = m.task_id left join datasets d on d.id = m.dataset_id where m.id = ${id}`;
    if (!m) return null;
    const runs = await tx<{ id: string; label: string; set_name: string; eval_set_id: string; score: number | null; n_passed: number; n_total: number; cost_per_1k: number | null; p50_ms: number | null; p95_ms: number | null; status: string }[]>`
      select r.id, r.label, s.name set_name, r.eval_set_id, r.score::float8, r.n_passed, r.n_total, r.cost_per_1k::float8, r.p50_ms, r.p95_ms, r.status from eval_runs r join eval_sets s on s.id = r.eval_set_id where r.model_version_id = ${id} order by r.created_at`;
    const [job] = await tx<{ status: string; state: Record<string, unknown>; error: string | null }[]>`select status, state, error from jobs where kind = 'fine_tune' and payload->>'model_version_id' = ${id} order by created_at desc limit 1`;
    return { m, runs, job };
  });
  if (!d) notFound();
  const { m, runs, job } = d;
  const base = findBaseModel(m.base_model);
  const ref = (m.provider_model_ref ?? {}) as { model_object_name?: string };
  return (
    <>
      <PageHeader
        title={<span>{m.name} {m.is_simulated && <SimBadge />}</span>}
        description={<>Task {m.task_name} · {m.purpose} · base <code>{m.base_model}</code></>}
        action={
          <div className="flex flex-wrap gap-2">
            {m.serving_model && m.status !== "promoted" && <form action={promoteAction}><input type="hidden" name="model_version_id" value={m.id} /><Submit variant="accent">Promote</Submit></form>}
            {m.status === "promoted" && <form action={retireAction}><input type="hidden" name="model_version_id" value={m.id} /><Submit variant="outline" confirm="Retire and route all traffic to the frontier model?">Retire</Submit></form>}
            {m.provider_job_id && m.status !== "training" && m.status !== "failed" && <a className={buttonVariants({ variant: "outline" })} href={`/api/models/${m.id}/export?kind=adapter`}>Export weights (adapter)</a>}
            <a className={buttonVariants({ variant: "outline" })} href={`/api/models/${m.id}/card`}>Model card</a>
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Registry record" />
          <Table><tbody>
            {[
              ["Status", <Badge key="s" tone={m.status === "promoted" ? "accent" : m.status === "failed" ? "bad" : "good"}>{m.status}</Badge>],
              ["Base model licence", <span key="l">{m.base_model_license}{base?.licenseUrl && <> · <a className="underline" href={base.licenseUrl} target="_blank" rel="noreferrer">terms</a></>}{base && !base.licenseVerified && <div className="text-xs text-[var(--color-warn)]">Confirm the licence on the model card before redistributing.</div>}</span>],
              ["Dataset", m.dataset_version ? `v${m.dataset_version}` : "–"],
              ["Training provider / job", `${m.training_provider} / ${m.provider_job_id ?? "–"}`],
              ["Job progress", job ? `${job.status}${job.state.provider_status ? ` (${String(job.state.provider_status)})` : ""}${job.error ? ` · ${job.error}` : ""}` : "–"],
              ["Serving", m.serving_model ? `${m.serving_provider} · ${m.serving_model}` : "not deployed"],
              ["Training tokens / cost", `${int(m.training_tokens)} / ${usd(m.training_cost_usd)}${m.is_simulated ? " (estimated, simulated)" : ""}`],
              ["Hosting cost model", m.cost_model ? (m.cost_model.kind === "per_hour" ? `$${m.cost_model.usdPerHour}/h × ${m.cost_model.replicas} (${m.cost_model.hardware})` : `$${m.cost_model.inputPer1M}/$${m.cost_model.outputPer1M} per 1M tokens`) : "–"],
            ].map(([k, v], i) => <tr key={i}><Td className="w-48 text-xs text-[var(--color-muted)]">{k}</Td><Td className="text-sm">{v}</Td></tr>)}
          </tbody></Table>
          <CardBody><Label>Hyperparameters</Label><Code>{JSON.stringify(m.hyperparams, null, 2)}</Code></CardBody>
        </Card>
        <div className="space-y-6">
          {m.status === "needs_deployment" && (
            <Card>
              <CardHeader title="Deploy to a dedicated endpoint" description="Together serves fine-tuned models on dedicated endpoints (billed per minute). Deploy, then paste the endpoint string." />
              <CardBody className="space-y-3">
                <Code>{`tg endpoints deploy "${ref.model_object_name ?? "<model_object_name>"}" --endpoint ${m.name}\n# then wait for DEPLOYMENT_STATE_READY: tg endpoints get <ENDPOINT_ID>`}</Code>
                <form action={setEndpointAction} className="flex gap-2">
                  <input type="hidden" name="model_version_id" value={m.id} />
                  <Input name="endpoint" placeholder="your-project-slug/endpoint-name" required />
                  <Submit>Save &amp; evaluate</Submit>
                </form>
              </CardBody>
            </Card>
          )}
          {m.gate && (
            <Card>
              <CardHeader title="Eval gate" />
              <CardBody className="text-sm">
                Score <b>{pct(m.gate.score)}</b> vs {m.gate.baseline} <b>{pct(m.gate.baseline_score)}</b>: delta {m.gate.delta != null ? `${(m.gate.delta * 100).toFixed(1)} pts` : "n/a"}, threshold {(m.gate.threshold * 100).toFixed(1)} pts →{" "}
                <Badge tone={m.gate.decision === "promoted" ? "good" : "bad"}>{m.gate.decision}</Badge>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Eval results" />
            <Table>
              <thead><tr><Th>Eval set</Th><Th className="text-right">Score</Th><Th className="text-right">Passed</Th><Th className="text-right">$/1k</Th><Th className="text-right">p50 / p95</Th></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id}><Td><Link className="underline" href={`/evals/${r.eval_set_id}`}>{r.set_name}</Link> <span className="text-xs text-[var(--color-muted)]">{r.status}</span></Td><Td className="num text-right">{pct(r.score)}</Td><Td className="num text-right">{r.n_passed}/{r.n_total}</Td><Td className="num text-right">{r.cost_per_1k == null ? "fixed" : usd(r.cost_per_1k, 4)}</Td><Td className="num text-right">{ms(r.p50_ms)} / {ms(r.p95_ms)}</Td></tr>
              ))}</tbody>
            </Table>
          </Card>
          {m.error && <Card><CardBody className="text-sm text-[var(--color-bad)]">{m.error}</CardBody></Card>}
        </div>
      </div>
    </>
  );
}
