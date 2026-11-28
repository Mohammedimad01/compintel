import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { importAction } from "../actions";
import { ImportForm } from "@/components/forms";
import { Badge, Card, CardBody, CardHeader, Empty, PageHeader, SimBadge, Table, Td, Th } from "@/components/ui";
import { ago, int, ms, usd } from "@/lib/utils";

export const dynamic = "force-dynamic";

const statusTone = (s: string) => (s === "ok" ? "good" : s === "fallback" ? "warn" : "bad") as "good" | "warn" | "bad";

export default async function Traces({ searchParams }: { searchParams: Promise<{ task?: string; status?: string; routed?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const { tasks, rows, total } = await asUser(u.id, async (tx) => {
    const tasks = await tx<{ id: string; name: string; slug: string }[]>`select id, name, slug from tasks order by created_at`;
    const where = tx`where true ${sp.task ? tx`and t.task_id = ${sp.task}` : tx``} ${sp.status ? tx`and t.status = ${sp.status}` : tx``} ${sp.routed === "owned" ? tx`and t.model_version_id is not null` : sp.routed === "frontier" ? tx`and t.model_version_id is null` : tx``}`;
    const rows = await tx<{ id: string; created_at: Date; source: string; model: string | null; provider: string | null; status: string; latency_ms: number | null; cost_usd: number | null; prompt_tokens: number | null; completion_tokens: number | null; feedback: string | null; is_simulated: boolean; is_synthetic: boolean; preview: string; routing: { target?: string; reason?: string } | null; task: string | null }[]>`
      select t.id, t.created_at, t.source, t.model, t.provider, t.status, t.latency_ms, t.cost_usd::float8, t.prompt_tokens, t.completion_tokens, t.feedback, t.is_simulated, t.is_synthetic, t.routing,
        left(coalesce((select m->>'content' from jsonb_array_elements(t.messages) m where m->>'role' = 'user' limit 1), ''), 140) preview, k.slug task
      from traces t left join tasks k on k.id = t.task_id ${where} order by t.created_at desc limit 100`;
    const [c] = await tx<{ n: number }[]>`select count(*)::int n from traces t ${where}`;
    return { tasks, rows, total: c!.n };
  });
  return (
    <>
      <PageHeader title="Traces" description="Every gateway request and imported log line: redacted prompt, output, model, tokens, latency, cost and the routing decision. Job: workflows into evals." />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link className="underline" href="/traces">All</Link>
        <Link className="underline" href="?routed=owned">Owned-routed</Link>
        <Link className="underline" href="?routed=frontier">Frontier-routed</Link>
        <Link className="underline" href="?status=fallback">Fallbacks</Link>
        <Link className="underline" href="?status=validation_failed">Validation failed</Link>
        {tasks.map((t) => <Link key={t.id} className="underline" href={`?task=${t.id}`}>{t.slug}</Link>)}
      </div>
      <Card className="mb-6">
        <CardHeader title={`${int(total)} traces`} description="Showing the latest 100" />
        {rows.length === 0 ? <Empty title="No traces yet">Send a request through the gateway or import historical logs below.</Empty> : (
          <Table>
            <thead><tr><Th>When</Th><Th>Input</Th><Th>Routed to</Th><Th>Status</Th><Th className="text-right">Tokens</Th><Th className="text-right">Latency</Th><Th className="text-right">Cost</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--color-bg)]">
                  <Td className="whitespace-nowrap text-xs text-[var(--color-muted)]">{ago(r.created_at)}<div>{r.source}</div></Td>
                  <Td className="max-w-md"><Link href={`/traces/${r.id}`} className="line-clamp-2 text-xs hover:underline">{r.preview}</Link><div className="mt-1 flex gap-1">{r.task && <Badge>{r.task}</Badge>}{r.is_synthetic && <Badge tone="warn">synthetic</Badge>}{r.is_simulated && <SimBadge />}</div></Td>
                  <Td className="text-xs">{r.provider}/{r.model}<div className="text-[var(--color-muted)]">{r.routing?.reason}</div></Td>
                  <Td><Badge tone={statusTone(r.status)}>{r.status}</Badge>{r.feedback && <Badge className="ml-1" tone={r.feedback === "good" ? "good" : "bad"}>{r.feedback}</Badge>}</Td>
                  <Td className="num text-right text-xs">{int(r.prompt_tokens)} / {int(r.completion_tokens)}</Td>
                  <Td className="num text-right text-xs">{ms(r.latency_ms)}</Td>
                  <Td className="num text-right text-xs">{r.cost_usd == null ? "–" : usd(r.cost_usd, 5)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="Bulk import historical traces" description="JSONL or CSV. Redaction runs before storage. `expected` is stored as a human-verified reference (gold)." />
        <CardBody>{tasks.length ? <ImportForm action={importAction} tasks={tasks} /> : <p className="text-sm text-[var(--color-muted)]">Send one gateway request first to create a task (or run demo step 1).</p>}</CardBody>
      </Card>
    </>
  );
}
