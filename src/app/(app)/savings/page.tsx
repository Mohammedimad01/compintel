import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { taskSavings } from "@/lib/services/savings";
import { Card, CardBody, CardHeader, Empty, PageHeader, Stat } from "@/components/ui";
import { int, pct, usd } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Savings() {
  const u = await requireUser();
  const tasks = await asUser(u.id, (tx) => tx<{ id: string }[]>`select id from tasks order by created_at`);
  const all = await Promise.all(tasks.map((t) => taskSavings(u.orgId, t.id)));
  return (
    <>
      <PageHeader title="Savings" description="Per task, last 30 days of gateway traffic: frontier vs owned cost at current volume, the quality delta on your eval, and routing. Computed only from recorded traces, eval runs and the price table." />
      {all.length === 0 && <Card><Empty title="No traffic yet" /></Card>}
      <div className="space-y-6">
        {all.map((s) => {
          const saved = s.frontier_monthly_usd != null && s.current_monthly_usd != null ? s.frontier_monthly_usd - s.current_monthly_usd : null;
          return (
            <Card key={s.task.id}>
              <CardHeader title={s.task.name} description={`Frontier: ${s.task.frontier_provider}/${s.task.frontier_model} · routing ${s.task.routing_mode}`} />
              <CardBody className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="All traffic on frontier (30d)" value={usd(s.frontier_monthly_usd, 2)} sub={`${int(s.requests)} requests`} />
                <Stat label="Actual (frontier share + owned hosting)" value={usd(s.current_monthly_usd, 2)} sub={s.owned_hosting_monthly_usd != null ? `owned hosting ${usd(s.owned_hosting_monthly_usd, 2)}` : "no owned model"} />
                <Stat label="Saved vs all-frontier" value={usd(saved, 2)} tone={saved == null ? undefined : saved >= 0 ? "good" : "bad"} sub={saved != null && saved < 0 ? "below break-even volume" : undefined} />
                <Stat label="Quality: owned vs frontier" value={s.quality.delta == null ? "–" : `${s.quality.delta >= 0 ? "+" : ""}${(s.quality.delta * 100).toFixed(1)} pts`} tone={s.quality.delta == null ? undefined : s.quality.delta >= 0 ? "good" : "bad"} sub={`${pct(s.quality.owned)} vs ${pct(s.quality.frontier)} on the primary eval`} />
                <Stat label="Routed to owned" value={int(s.routed_owned)} sub={`${int(s.routed_frontier)} to frontier · ${int(s.fallbacks)} fallbacks`} />
                {s.projection && <Stat label={`PROJECTION at ${int(s.projection.volume)} req/mo`} value={`${usd(s.projection.frontier_usd, 0)} → ${usd(s.projection.owned_usd, 0)}`} sub="frontier → owned, per-request averages above × volume" />}
                {s.break_even_requests_per_month != null && <Stat label="Break-even volume (dedicated hosting)" value={`${int(s.break_even_requests_per_month)}/mo`} sub="requests at which fixed hosting = frontier spend" />}
              </CardBody>
              {s.labels.length > 0 && (
                <CardBody className="border-t border-[var(--color-line)]">
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-[var(--color-muted)]">{s.labels.map((l, i) => <li key={i}>{l}</li>)}</ul>
                </CardBody>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
