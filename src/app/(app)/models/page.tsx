import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { Badge, Card, CardHeader, Empty, PageHeader, SimBadge, Table, Td, Th } from "@/components/ui";
import { ago, pct, usd } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Models() {
  const u = await requireUser();
  const rows = await asUser(u.id, (tx) => tx<{ id: string; name: string; task: string; base_model: string; base_model_license: string; status: string; purpose: string; is_simulated: boolean; score: number | null; dataset_version: number | null; training_cost_usd: number | null; created_at: Date }[]>`
    select m.id, m.name, t.name task, m.base_model, m.base_model_license, m.status, m.purpose, m.is_simulated, m.training_cost_usd::float8, m.created_at,
      (m.eval_scores -> t.primary_eval_set_id::text ->> 'score')::float8 score, d.version dataset_version
    from model_versions m join tasks t on t.id = m.task_id left join datasets d on d.id = m.dataset_id order by m.created_at desc`);
  return (
    <>
      <PageHeader title="Model registry" description="Every owned model version: base model and licence, dataset version, eval scores, status. Export the weights at any time." />
      <Card>
        <CardHeader title={`${rows.length} versions`} />
        {rows.length === 0 ? <Empty title="No models yet">Start a fine-tune from a task page.</Empty> : (
          <Table>
            <thead><tr><Th>Version</Th><Th>Task</Th><Th>Base model · licence</Th><Th>Dataset</Th><Th className="text-right">Primary eval</Th><Th className="text-right">Training cost</Th><Th>Status</Th></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id}>
                <Td><Link className="font-medium hover:underline" href={`/models/${m.id}`}>{m.name}</Link><div className="text-xs text-[var(--color-muted)]">{m.purpose} · {ago(m.created_at)}</div>{m.is_simulated && <SimBadge />}</Td>
                <Td className="text-xs">{m.task}</Td>
                <Td className="text-xs">{m.base_model}<div className="text-[var(--color-muted)]">{m.base_model_license}</div></Td>
                <Td>{m.dataset_version ? `v${m.dataset_version}` : "–"}</Td>
                <Td className="num text-right">{pct(m.score)}</Td>
                <Td className="num text-right text-xs">{usd(m.training_cost_usd)}{m.is_simulated && m.training_cost_usd != null && <div className="text-[var(--color-muted)]">estimated</div>}</Td>
                <Td><Badge tone={m.status === "promoted" ? "accent" : m.status === "candidate" ? "good" : m.status === "failed" ? "bad" : "neutral"}>{m.status}</Badge></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
