import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { env } from "@/lib/env";
import { Badge, Card, CardBody, CardHeader, Code, Empty, PageHeader, SimBadge, Table, Td, Th, buttonVariants } from "@/components/ui";
import { ago, int, pct } from "@/lib/utils";
import { snippets } from "@/lib/snippets";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const u = await requireUser();
  const data = await asUser(u.id, async (tx) => {
    const tasks = await tx<{ id: string; slug: string; name: string; routing_mode: string; frontier_model: string; promoted: string | null; traces: number; owned_traces: number; owned_score: number | null; frontier_score: number | null }[]>`
      select t.id, t.slug, t.name, t.routing_mode, t.frontier_provider || '/' || t.frontier_model frontier_model, m.name promoted,
        (select count(*)::int from traces x where x.task_id = t.id) traces,
        (select count(*)::int from traces x where x.task_id = t.id and x.model_version_id is not null) owned_traces,
        (select score::float8 from eval_runs r where r.eval_set_id = t.primary_eval_set_id and r.model_version_id = t.promoted_model_version_id and r.status = 'succeeded' order by created_at desc limit 1) owned_score,
        (select score::float8 from eval_runs r where r.eval_set_id = t.primary_eval_set_id and r.model_version_id is null and r.provider = t.frontier_provider and r.model = t.frontier_model and r.status = 'succeeded' order by created_at desc limit 1) frontier_score
      from tasks t left join model_versions m on m.id = t.promoted_model_version_id order by t.created_at`;
    const audit = await tx<{ actor: string; action: string; target: string | null; created_at: Date }[]>`select actor, action, target, created_at from audit_log order by created_at desc limit 12`;
    const keys = await tx<{ n: number }[]>`select count(*)::int n from api_keys where revoked_at is null`;
    return { tasks, audit, keys: keys[0]!.n };
  });
  const sn = snippets(env.appUrl);
  return (
    <>
      <PageHeader
        title="Overview"
        description="Every task you route through the gateway, its owned model, and how that model compares with the frontier model on your eval."
        action={<Link href="/demo" className={buttonVariants({ variant: "accent" })}>Run the demo story</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Tasks" description="A task is one repeatable workflow, tagged with the x-oyi-task header." />
          {data.tasks.length === 0 ? (
            <Empty title="No traffic yet">Create an API key in <Link className="underline" href="/settings">Settings</Link>, then send a request (snippet on the right), or run the <Link className="underline" href="/demo">demo story</Link>.</Empty>
          ) : (
            <Table>
              <thead><tr><Th>Task</Th><Th>Routing</Th><Th>Owned model</Th><Th className="text-right">Traces</Th><Th className="text-right">Owned vs frontier (eval)</Th></tr></thead>
              <tbody>
                {data.tasks.map((t) => (
                  <tr key={t.id}>
                    <Td><Link className="font-medium hover:underline" href={`/tasks/${t.id}`}>{t.name}</Link><div className="text-xs text-[var(--color-muted)]">{t.slug} · {t.frontier_model}{t.frontier_model.startsWith("mock/") && <> · <SimBadge /></>}</div></Td>
                    <Td><Badge tone={t.routing_mode === "frontier" ? "neutral" : "accent"}>{t.routing_mode}</Badge></Td>
                    <Td>{t.promoted ?? <span className="text-[var(--color-muted)]">–</span>}</Td>
                    <Td className="num text-right">{int(t.traces)}<div className="text-xs text-[var(--color-muted)]">{int(t.owned_traces)} owned</div></Td>
                    <Td className="num text-right">{pct(t.owned_score)} <span className="text-[var(--color-muted)]">vs</span> {pct(t.frontier_score)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Adopt in one change" description={data.keys ? `${data.keys} active API key(s)` : "Create a key in Settings first"} />
          <CardBody className="space-y-3">
            <div className="text-xs font-medium text-[var(--color-muted)]">Node (openai SDK)</div>
            <Code>{sn.node}</Code>
            <div className="text-xs font-medium text-[var(--color-muted)]">Python</div>
            <Code>{sn.python}</Code>
          </CardBody>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader title="Activity" description="Audit log (append-only)" />
          <Table>
            <tbody>
              {data.audit.map((a, i) => (
                <tr key={i}><Td className="w-32 text-xs text-[var(--color-muted)]">{ago(a.created_at)}</Td><Td className="font-mono text-xs">{a.action}</Td><Td className="text-xs text-[var(--color-muted)]">{a.actor}</Td><Td className="truncate font-mono text-xs text-[var(--color-muted)]">{a.target}</Td></tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
