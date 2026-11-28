import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { feedbackAction } from "../../actions";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Code, Label, PageHeader, SimBadge, Textarea } from "@/components/ui";
import { int, ms, usd } from "@/lib/utils";
import type { Trace } from "@/lib/types";

export const dynamic = "force-dynamic";

const pretty = (s: string | null) => { if (!s) return "–"; try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

export default async function TraceDetail({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const [t] = await asUser(u.id, (tx) => tx<Trace[]>`select * from traces where id = ${id}`);
  if (!t) notFound();
  return (
    <>
      <PageHeader title="Trace" description={<span className="font-mono text-xs">{t.id}</span>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge>{t.source}</Badge><Badge tone={t.status === "ok" ? "good" : "bad"}>{t.status}</Badge>
        {t.is_simulated && <SimBadge />}{t.is_synthetic && <Badge tone="warn">synthetic data</Badge>}
        {t.feedback && <Badge tone={t.feedback === "good" ? "good" : "bad"}>feedback: {t.feedback}</Badge>}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Request (redacted)" description={`${t.provider}/${t.model} · ${int(t.prompt_tokens)} in / ${int(t.completion_tokens)} out · ${ms(t.latency_ms)} · ${t.cost_usd == null ? "cost n/a" : usd(t.cost_usd, 6)}`} />
          <CardBody className="space-y-3">
            {t.messages.map((m, i) => <div key={i}><div className="mb-1 text-xs font-medium text-[var(--color-muted)]">{m.role}</div><Code>{m.content}</Code></div>)}
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Output" />
            <CardBody className="space-y-3">
              <Code>{pretty(t.output)}</Code>
              {t.reference_output && <><div className="text-xs font-medium text-[var(--color-muted)]">Reference (gold)</div><Code>{pretty(t.reference_output)}</Code></>}
              {t.corrected_output && <><div className="text-xs font-medium text-[var(--color-good)]">Correction</div><Code>{pretty(t.corrected_output)}</Code></>}
              {t.error && <p className="text-sm text-[var(--color-bad)]">{t.error}</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Routing decision" />
            <CardBody><Code>{JSON.stringify(t.routing, null, 2)}</Code></CardBody>
          </Card>
          <Card>
            <CardHeader title="Feedback" description="Same as POST /api/v1/feedback. Corrections flow into the next dataset version." />
            <CardBody>
              <form action={feedbackAction} className="space-y-3">
                <input type="hidden" name="trace_id" value={t.id} />
                <div><Label hint="leave as-is to rate only">Corrected output</Label><Textarea name="corrected_output" rows={6} defaultValue={t.corrected_output ?? ""} placeholder={t.output ?? ""} /></div>
                <div className="flex gap-2">
                  <Submit size="sm" variant="outline" name="rating" value="good">Mark good</Submit>
                  <Submit size="sm" variant="danger" name="rating" value="bad">Mark bad / submit correction</Submit>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
