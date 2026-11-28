import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { compareRuns } from "@/lib/services/evals";
import { correctEvalItemAction, startEvalAction } from "../../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Code, Input, Label, PageHeader, Select, SimBadge, Table, Td, Th, Textarea } from "@/components/ui";
import { int, ms, pct, usd } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Run = { id: string; label: string; provider: string; model: string; model_version_id: string | null; status: string; n_total: number; n_done: number; n_passed: number; score: number | null; cost_usd: number; cost_per_1k: number | null; p50_ms: number | null; p95_ms: number | null; is_simulated: boolean; judge_prompt: string | null; error: string | null };

function fieldDiff(details: Record<string, unknown> | null) {
  const f = details?.fields as Record<string, { expected: unknown; got: unknown; match: boolean }> | undefined;
  if (!f) return details?.error ? String(details.error) : details?.reason ? String(details.reason) : "";
  return Object.entries(f).filter(([, v]) => !v.match).map(([k, v]) => `${k}: ${JSON.stringify(v.got)} ≠ ${JSON.stringify(v.expected)}`).join(" · ");
}

export default async function EvalSet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const data = await asUser(u.id, async (tx) => {
    const [set] = await tx<{ id: string; name: string; grader: Record<string, unknown>; task_id: string; task: string; frontier: string }[]>`
      select s.id, s.name, s.grader, s.task_id, t.name task, t.frontier_provider || '/' || t.frontier_model frontier from eval_sets s join tasks t on t.id = s.task_id where s.id = ${id}`;
    if (!set) return null;
    const runs = await tx<Run[]>`select id, label, provider, model, model_version_id, status, n_total, n_done, n_passed, score::float8, cost_usd::float8, cost_per_1k::float8, p50_ms, p95_ms, is_simulated, judge_prompt, error from eval_runs where eval_set_id = ${id} order by created_at`;
    const models = await tx<{ id: string; name: string }[]>`select id, name from model_versions where task_id = ${set.task_id} and serving_model is not null order by created_at`;
    const [{ n }] = (await tx<{ n: number }[]>`select count(*)::int n from eval_items where eval_set_id = ${id}`) as unknown as [{ n: number }];
    return { set, runs, models, n };
  });
  if (!data) notFound();
  const { set, runs, models, n } = data;
  const done = runs.filter((r) => r.status === "succeeded");
  const cmp = done.length ? await compareRuns(u.orgId, id, done.map((r) => r.id)) : [];
  const failing = cmp.filter((c) => Object.values(c.runs).some((r) => r.passed === false));
  const shown = (sp.show === "all" ? cmp : failing).slice(0, 60);
  return (
    <>
      <PageHeader title={set.name} description={<>Task <Link className="underline" href={`/tasks/${set.task_id}`}>{set.task}</Link> · {int(n)} items · grader <code>{String(set.grader.type)}</code></>} />
      <Card className="mb-6">
        <CardHeader title="Runs" description="Same items, same grader, every model. Cost/1k and latency are computed from the run." />
        <Table>
          <thead><tr><Th>Model</Th><Th className="text-right" title="mean grader score">Score (mean)</Th><Th className="text-right" title="items where the grader passed">Pass rate</Th><Th className="text-right">Cost / 1k req</Th><Th className="text-right">p50 / p95</Th><Th>Status</Th></tr></thead>
          <tbody>{runs.map((r) => (
            <tr key={r.id}>
              <Td><div className="font-medium">{r.label}</div><div className="text-xs text-[var(--color-muted)]">{r.provider}/{r.model}</div>{r.is_simulated && <SimBadge />}</Td>
              <Td className="num text-right text-base font-semibold">{pct(r.score)}</Td>
              <Td className="num text-right">{r.n_total ? pct(r.n_passed / r.n_total) : "–"}<div className="text-xs text-[var(--color-muted)]">{r.n_passed}/{r.n_total}</div></Td>
              <Td className="num text-right">{r.cost_per_1k == null ? <span title="Dedicated hosting is billed per hour; see Savings">fixed capacity</span> : usd(r.cost_per_1k, 4)}</Td>
              <Td className="num whitespace-nowrap text-right">{r.is_simulated ? <span className="text-[var(--color-muted)]">n/a (sim)</span> : <>{ms(r.p50_ms)} / {ms(r.p95_ms)}</>}</Td>
              <Td><Badge tone={r.status === "succeeded" ? "good" : r.status === "failed" ? "bad" : "accent"}>{r.status}{r.status === "running" ? ` ${r.n_done}/${r.n_total}` : ""}</Badge>{r.error && <div className="text-xs text-[var(--color-bad)]">{r.error}</div>}</Td>
            </tr>
          ))}</tbody>
        </Table>
        <CardBody className="border-t border-[var(--color-line)]">
          <form action={startEvalAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="eval_set_id" value={set.id} />
            <div className="min-w-56"><Label>Owned model</Label><Select name="model_version_id" defaultValue=""><option value="">(use the provider/model field)</option>{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
            <div className="min-w-64"><Label hint="provider/model">Or any model</Label><Input name="target" defaultValue={set.frontier} placeholder="openai/gpt-5-mini · together/Qwen/Qwen3.5-9B · mock/frontier-sim" /></div>
            <Submit size="md">Run eval</Submit>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={sp.show === "all" ? `All items (first 60)` : `Where models fail: ${failing.length} items`}
          description="Side by side. A red cell means that model got the item wrong, with the field-level diff."
          action={<Link className="text-sm underline" href={sp.show === "all" ? "?" : "?show=all"}>{sp.show === "all" ? "Failures only" : "Show all"}</Link>}
        />
        <Table>
          <thead><tr><Th className="w-[30%]">Input</Th><Th>Gold</Th>{done.map((r) => <Th key={r.id}>{r.label}</Th>)}</tr></thead>
          <tbody>{shown.map((c) => (
            <tr key={c.item_id}>
              <Td className="text-xs"><div className="line-clamp-4 whitespace-pre-wrap">{c.input.split("\n\n").slice(1).join("\n\n") || c.input}</div></Td>
              <Td className="text-xs">
                <details><summary className="cursor-pointer font-mono">{c.gold.slice(0, 60)}…</summary>
                  <form action={correctEvalItemAction} className="mt-2 space-y-2">
                    <input type="hidden" name="item_id" value={c.item_id} /><input type="hidden" name="eval_set_id" value={set.id} />
                    <Textarea name="gold" rows={5} defaultValue={c.gold} /><Submit size="sm" variant="outline">Save corrected gold</Submit>
                  </form>
                </details>
              </Td>
              {done.map((r) => {
                const x = c.runs[r.id];
                return <Td key={r.id} className={x?.passed ? "text-xs text-[var(--color-good)]" : "bg-[var(--color-bad-soft)] text-xs text-[var(--color-bad)]"}>{x?.passed ? "✓" : fieldDiff(x?.details ?? null) || "✗"}</Td>;
              })}
            </tr>
          ))}</tbody>
        </Table>
      </Card>
      {runs.find((r) => r.judge_prompt) && (
        <Card className="mt-6"><CardHeader title="LLM judge prompt (stored with every result)" /><CardBody><Code>{runs.find((r) => r.judge_prompt)!.judge_prompt!}</Code></CardBody></Card>
      )}
    </>
  );
}
