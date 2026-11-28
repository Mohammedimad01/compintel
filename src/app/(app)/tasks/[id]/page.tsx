import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { BASE_MODELS } from "@/lib/models/catalog";
import { buildDatasetAction, buildEvalSetAction, newBaseAction, retrainAction, startFineTuneAction, updateRedactionAction, updateTaskAction } from "../../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Input, Label, PageHeader, Select, SimBadge, Table, Td, Th, Textarea } from "@/components/ui";
import { ago, int, pct } from "@/lib/utils";
import type { ModelVersion, Task } from "@/lib/types";

export const dynamic = "force-dynamic";

const mvTone = (s: string) => (s === "promoted" ? "accent" : s === "candidate" ? "good" : s === "failed" ? "bad" : "neutral") as "accent" | "good" | "bad" | "neutral";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const d = await asUser(u.id, async (tx) => {
    const [task] = await tx<Task[]>`select * from tasks where id = ${id}`;
    if (!task) return null;
    const evalSets = await tx<{ id: string; name: string; n: number; grader: { type: string } }[]>`select s.id, s.name, s.grader, (select count(*)::int from eval_items i where i.eval_set_id = s.id) n from eval_sets s where task_id = ${id} order by created_at`;
    const datasets = await tx<{ id: string; version: number; n_examples: number; n_corrections: number; leakage_report: Record<string, number>; created_at: Date }[]>`select id, version, n_examples, n_corrections, leakage_report, created_at from datasets where task_id = ${id} order by version desc`;
    const models = await tx<ModelVersion[]>`select * from model_versions where task_id = ${id} order by created_at desc`;
    const [counts] = await tx<{ traces: number; corrections: number; with_ref: number }[]>`select count(*)::int traces, count(*) filter (where corrected_output is not null)::int corrections, count(*) filter (where reference_output is not null)::int with_ref from traces where task_id = ${id}`;
    return { task, evalSets, datasets, models, counts: counts! };
  });
  if (!d) notFound();
  const { task, evalSets, datasets, models, counts } = d;
  const promoted = models.find((m) => m.id === task.promoted_model_version_id);
  const pes = task.primary_eval_set_id;
  const usedCorrections = datasets[0]?.n_corrections ?? 0;
  return (
    <>
      <PageHeader title={task.name} description={<>Slug <code>{task.slug}</code> · frontier <code>{task.frontier_provider}/{task.frontier_model}</code> · {int(counts.traces)} traces ({int(counts.with_ref)} with gold, {int(counts.corrections)} corrected)</>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Serve & route" description="The gateway routes this task's traffic by this policy. Every decision is logged on the trace." />
          <CardBody>
            <div className="mb-4 text-sm">Promoted owned model: {promoted ? <Link className="font-medium underline" href={`/models/${promoted.id}`}>{promoted.name}</Link> : <span className="text-[var(--color-muted)]">none, so all traffic goes to the frontier model</span>}</div>
            <form action={updateTaskAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="task_id" value={task.id} />
              <div><Label>Routing policy</Label>
                <Select name="routing_mode" defaultValue={task.routing_mode}>
                  <option value="frontier">Frontier only</option>
                  <option value="owned">Always owned model</option>
                  <option value="canary">Canary: % of traffic to owned</option>
                  <option value="fallback">Owned, fall back to frontier on invalid output</option>
                </Select></div>
              <div><Label>Canary %</Label><Input name="canary_percent" type="number" min={0} max={100} defaultValue={task.canary_percent} /></div>
              <div><Label hint="points on the eval">Promotion threshold</Label><Input name="promotion_threshold" type="number" step="0.1" defaultValue={Number(task.promotion_threshold) * 100} /></div>
              <div><Label>Frontier model</Label><Input name="frontier_model" defaultValue={task.frontier_model} /></div>
              <input type="hidden" name="frontier_provider" value={task.frontier_provider} />
              <div className="sm:col-span-2"><Submit size="sm">Save policy</Submit></div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Evaluate" description="Turn the workflow into an eval: sample traces, dedupe, gold = correction ▸ reference ▸ output." />
          <CardBody className="space-y-4">
            {evalSets.length > 0 && (
              <ul className="space-y-1 text-sm">{evalSets.map((e) => <li key={e.id}><Link className="underline" href={`/evals/${e.id}`}>{e.name}</Link> · {e.n} items · {e.grader.type}{e.id === pes && <Badge tone="accent" className="ml-2">primary</Badge>}</li>)}</ul>
            )}
            <form action={buildEvalSetAction} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="task_id" value={task.id} />
              <div><Label>Name</Label><Input name="name" defaultValue={`${task.slug}-eval-${evalSets.length + 1}`} /></div>
              <div><Label>Size</Label><Input name="size" type="number" defaultValue={300} /></div>
              <div><Label>Grader</Label><Select name="grader" defaultValue={task.output_schema ? "json" : "exact"}>
                <option value="json">JSON schema + field match</option><option value="exact">Exact match</option><option value="regex">Regex</option><option value="numeric">Numeric tolerance</option><option value="llm_judge">LLM-as-judge</option></Select></div>
              <div className="sm:col-span-3"><Label hint="LLM judge only">Rubric</Label><Textarea name="rubric" rows={2} placeholder="Score 1 if the category and priority match the reference; 0.5 if only the category matches; else 0." /></div>
              <div><Label hint="judge">Judge provider / model</Label><div className="flex gap-1"><Input name="judge_provider" defaultValue="openai" /><Input name="judge_model" defaultValue="gpt-5-mini" /></div></div>
              <div><Label hint="regex grader">Pattern</Label><Input name="pattern" placeholder="ORD-\d{6}" /></div>
              <div><Label hint="numeric grader">Tolerance / field</Label><div className="flex gap-1"><Input name="tolerance" placeholder="0.01" /><Input name="field" placeholder="amount" /></div></div>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="only_reference" defaultChecked={counts.with_ref > 0} /> Only traces with a human-verified reference</label>
              <div><Submit size="sm">Build eval set</Submit></div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Train: datasets" description="Versioned. Eval items are always held out; duplicates and near-duplicates of eval items are removed." />
          <Table>
            <thead><tr><Th>Version</Th><Th className="text-right">Examples</Th><Th className="text-right">Corrections</Th><Th>Leakage check</Th><Th /></tr></thead>
            <tbody>{datasets.map((ds) => (
              <tr key={ds.id}>
                <Td>v{ds.version}<div className="text-xs text-[var(--color-muted)]">{ago(ds.created_at)}</div></Td>
                <Td className="num text-right">{int(ds.n_examples)}</Td>
                <Td className="num text-right">{int(ds.n_corrections)}</Td>
                <Td className="text-xs">{ds.leakage_report.excluded_eval_exact} eval held out · {ds.leakage_report.excluded_eval_near_dup} near-dup · {ds.leakage_report.excluded_duplicate} dup · {ds.leakage_report.excluded_invalid} invalid · {ds.leakage_report.excluded_bad_feedback} bad</Td>
                <Td><a className="text-xs underline" href={`/api/datasets/${ds.id}/download`}>JSONL</a></Td>
              </tr>
            ))}</tbody>
          </Table>
          <CardBody>
            <form action={buildDatasetAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="task_id" value={task.id} />
              <div><Label hint="Jaccard, 5-grams">Near-dup threshold</Label><Input name="near_dup" defaultValue="0.9" className="w-24" /></div>
              <Submit size="sm" variant="outline">Build dataset v{(datasets[0]?.version ?? 0) + 1}</Submit>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Train: fine-tune (LoRA SFT)" description="Through the TrainingProvider interface. Hyperparameters and dataset version are stored for reproducibility." />
          <CardBody>
            <form action={startFineTuneAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="task_id" value={task.id} />
              <div><Label>Dataset</Label><Select name="dataset_id" required>{datasets.map((ds) => <option key={ds.id} value={ds.id}>v{ds.version} ({ds.n_examples})</option>)}</Select></div>
              <div><Label>Base model</Label><Select name="base_model">{BASE_MODELS.map((b) => <option key={b.id} value={b.id}>{b.label}: {b.license}</option>)}</Select></div>
              <div><Label>Epochs</Label><Input name="n_epochs" type="number" defaultValue={3} /></div>
              <div><Label>Learning rate</Label><Input name="learning_rate" defaultValue="0.00001" /></div>
              <div className="sm:col-span-2"><Submit size="sm" variant="accent">Start fine-tune</Submit>{!datasets.length && <span className="ml-2 text-xs text-[var(--color-muted)]">Build a dataset first.</span>}</div>
            </form>
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Model versions" description="Registry: base model, dataset version, eval scores, status." action={<Link className="text-sm underline" href="/models">registry →</Link>} />
          <Table>
            <thead><tr><Th>Version</Th><Th>Base model</Th><Th>Dataset</Th><Th className="text-right">Primary eval</Th><Th>Gate</Th><Th>Status</Th></tr></thead>
            <tbody>{models.map((m) => (
              <tr key={m.id}>
                <Td><Link className="font-medium hover:underline" href={`/models/${m.id}`}>{m.name}</Link> <span className="text-xs text-[var(--color-muted)]">{m.purpose}</span> {m.is_simulated && <SimBadge />}</Td>
                <Td className="text-xs">{m.base_model}</Td>
                <Td className="text-xs">v{(m.hyperparams as { dataset_version?: number }).dataset_version}</Td>
                <Td className="num text-right">{pes ? pct(m.eval_scores[pes]?.score) : "–"}</Td>
                <Td className="text-xs">{m.gate ? <Badge tone={m.gate.decision === "promoted" ? "good" : m.gate.decision === "rejected" ? "bad" : "neutral"}>{m.gate.decision} {m.gate.delta != null ? `(${m.gate.delta >= 0 ? "+" : ""}${(m.gate.delta * 100).toFixed(1)} pts)` : ""}</Badge> : "–"}</Td>
                <Td><Badge tone={mvTone(m.status)}>{m.status}</Badge></Td>
              </tr>
            ))}</tbody>
          </Table>
          <CardBody className="flex flex-wrap gap-6 border-t border-[var(--color-line)]">
            <form action={retrainAction} className="space-y-1">
              <input type="hidden" name="task_id" value={task.id} />
              <Submit size="sm" variant="accent">Retrain with corrections → eval gate → promote</Submit>
              <p className="text-xs text-[var(--color-muted)]">{counts.corrections - usedCorrections > 0 ? `${counts.corrections - usedCorrections} new corrections since the last dataset.` : "New dataset version with all corrections so far."} Promoted only if it beats {promoted?.name ?? "the current model"} by ≥ {(Number(task.promotion_threshold) * 100).toFixed(1)} pts.</p>
            </form>
            <form action={newBaseAction} className="flex items-end gap-2">
              <input type="hidden" name="task_id" value={task.id} />
              <div><Label>Carry forward to a new base model</Label><Select name="base_model">{BASE_MODELS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></div>
              <Submit size="sm" variant="outline">Re-run on new base</Submit>
            </form>
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="PII redaction" description="Applied before anything is stored: prompts, outputs, corrections." />
          <CardBody>
            <form action={updateRedactionAction} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="task_id" value={task.id} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={task.redaction.enabled} /> Redaction enabled</label>
              <div className="flex flex-wrap gap-3 text-sm">{(["email", "phone", "credit_card", "iban"] as const).map((b) => <label key={b} className="flex items-center gap-1"><input type="checkbox" name="builtin" value={b} defaultChecked={task.redaction.builtin.includes(b)} />{b}</label>)}</div>
              <div><Label hint="one per line: name=regex">Custom patterns</Label><Textarea name="custom" rows={2} defaultValue={task.redaction.custom.map((c) => `${c.name}=${c.pattern}`).join("\n")} placeholder="employee_id=EMP-\d+" /></div>
              <div><Submit size="sm" variant="outline">Save redaction</Submit></div>
            </form>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
