import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { failureInbox } from "@/lib/services/feedback";
import { feedbackAction, retrainAction } from "../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Empty, PageHeader, Table, Td, Th, Textarea } from "@/components/ui";
import { ago } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Inbox() {
  const u = await requireUser();
  const tasks = await asUser(u.id, (tx) => tx<{ id: string; name: string; promoted: string | null }[]>`select id, name, promoted_model_version_id promoted from tasks order by created_at`);
  const rows = await failureInbox(u.orgId);
  const open = rows.filter((r) => !r.corrected_output);
  const corrected = rows.filter((r) => r.corrected_output);
  const pending = corrected.filter((r) => !r.in_dataset);
  return (
    <>
      <PageHeader title="Failure inbox" description="Failed validations, fallbacks and negative feedback. Correct them here (or via POST /api/v1/feedback). Corrections go into the next dataset version. Job: production failures into improvements." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card><CardBody><div className="text-xs text-[var(--color-muted)]">Needs a correction</div><div className="num text-2xl font-semibold">{open.length}</div></CardBody></Card>
        <Card><CardBody><div className="text-xs text-[var(--color-muted)]">Corrected, not yet trained on</div><div className="num text-2xl font-semibold">{pending.length}</div></CardBody></Card>
        <Card><CardBody>
          {tasks.filter((t) => t.promoted).map((t) => (
            <form key={t.id} action={retrainAction} className="space-y-1">
              <input type="hidden" name="task_id" value={t.id} />
              <Submit variant="accent" size="sm" className="w-full">Add {pending.length} corrections → retrain {t.name}</Submit>
            </form>
          ))}
          {!tasks.some((t) => t.promoted) && <p className="text-sm text-[var(--color-muted)]">Promote a model to enable retraining.</p>}
        </CardBody></Card>
      </div>
      <Card>
        <CardHeader title={`${rows.length} items`} />
        {rows.length === 0 ? <Empty title="Nothing failing">Owned-model failures, fallbacks and 👎 feedback land here.</Empty> : (
          <Table>
            <thead><tr><Th>When</Th><Th className="w-[35%]">Input</Th><Th>Why</Th><Th className="w-[30%]">Correction</Th></tr></thead>
            <tbody>{rows.slice(0, 80).map((r) => (
              <tr key={r.id}>
                <Td className="text-xs text-[var(--color-muted)]">{ago(r.created_at)}<div>{r.model}</div></Td>
                <Td className="text-xs"><Link href={`/traces/${r.id}`} className="line-clamp-4 whitespace-pre-wrap hover:underline">{r.messages.find((m) => m.role === "user")?.content.split("\n\n").slice(1).join("\n\n")}</Link></Td>
                <Td className="space-y-1 text-xs">
                  {r.status !== "ok" && <Badge tone={r.status === "fallback" ? "warn" : "bad"}>{r.status}</Badge>}
                  {r.feedback === "bad" && <Badge tone="bad">👎 feedback</Badge>}
                  {r.error && <div className="text-[var(--color-bad)]">{r.error}</div>}
                  <div className="font-mono text-[var(--color-muted)]">{(r.output ?? "").slice(0, 120)}</div>
                </Td>
                <Td>
                  {r.corrected_output ? (
                    <div className="text-xs"><Badge tone="good">corrected</Badge>{r.in_dataset && <Badge tone="accent" className="ml-1">in dataset</Badge>}<div className="mt-1 font-mono text-[var(--color-muted)]">{r.corrected_output.slice(0, 120)}</div></div>
                  ) : (
                    <form action={feedbackAction} className="space-y-1">
                      <input type="hidden" name="trace_id" value={r.id} /><input type="hidden" name="rating" value="bad" />
                      <Textarea name="corrected_output" rows={3} defaultValue={r.reference_output ?? r.output ?? ""} />
                      <Submit size="sm" variant="outline">Save correction</Submit>
                    </form>
                  )}
                </Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
