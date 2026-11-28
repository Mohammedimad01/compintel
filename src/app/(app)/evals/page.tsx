import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { Badge, Card, CardHeader, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { ago, int } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Evals() {
  const u = await requireUser();
  const sets = await asUser(u.id, (tx) => tx<{ id: string; name: string; task: string; task_id: string; grader: { type: string }; n: number; runs: number; created_at: Date; primary: boolean }[]>`
    select s.id, s.name, t.name task, t.id task_id, s.grader, s.created_at, (t.primary_eval_set_id = s.id) "primary",
      (select count(*)::int from eval_items i where i.eval_set_id = s.id) n,
      (select count(*)::int from eval_runs r where r.eval_set_id = s.id) runs
    from eval_sets s join tasks t on t.id = s.task_id order by s.created_at desc`);
  return (
    <>
      <PageHeader title="Evals" description="Your workflow, turned into a measurable test. Build eval sets from traces on a task page." />
      <Card>
        <CardHeader title="Eval sets" />
        {sets.length === 0 ? <Empty title="No eval sets yet">Open a task and click “Build eval set”.</Empty> : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Task</Th><Th>Grader</Th><Th className="text-right">Items</Th><Th className="text-right">Runs</Th><Th>Created</Th></tr></thead>
            <tbody>{sets.map((s) => (
              <tr key={s.id}>
                <Td><Link className="font-medium hover:underline" href={`/evals/${s.id}`}>{s.name}</Link>{s.primary && <Badge tone="accent" className="ml-2">primary</Badge>}</Td>
                <Td><Link className="hover:underline" href={`/tasks/${s.task_id}`}>{s.task}</Link></Td>
                <Td><Badge>{s.grader.type}</Badge></Td>
                <Td className="num text-right">{int(s.n)}</Td><Td className="num text-right">{s.runs}</Td>
                <Td className="text-xs text-[var(--color-muted)]">{ago(s.created_at)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
