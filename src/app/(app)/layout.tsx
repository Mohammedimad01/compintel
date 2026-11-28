import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, clearDevSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { JobTicker } from "@/components/client";
import { Badge } from "@/components/ui";

async function logout() {
  "use server";
  await clearDevSession();
  if (env.supabaseAuthEnabled) await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/demo", label: "Demo story" },
  { href: "/traces", label: "Traces", job: "Capture" },
  { href: "/evals", label: "Evals", job: "Evaluate" },
  { href: "/models", label: "Models", job: "Train" },
  { href: "/inbox", label: "Failure inbox", job: "Improve" },
  { href: "/savings", label: "Savings" },
  { href: "/settings", label: "Settings & keys" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const [row] = await db()<{ active: number; inbox: number }[]>`
    select (select count(*)::int from jobs where org_id = ${u.orgId} and status in ('queued','running')) active,
           (select count(*)::int from traces where org_id = ${u.orgId} and (status in ('validation_failed','fallback') or feedback = 'bad') and corrected_output is null) inbox`;
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-[var(--color-line)] bg-[var(--color-panel)] md:w-56 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-4 py-4 md:block">
          <Link href="/dashboard" className="block">
            <div className="text-sm font-semibold tracking-tight">Compintel</div>
            <div className="text-xs text-[var(--color-muted)]">Own your intelligence</div>
          </Link>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:pb-4">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center justify-between whitespace-nowrap rounded-md px-3 py-1.5 text-sm hover:bg-[var(--color-bg)]">
              <span>{n.label}</span>
              {n.href === "/inbox" && row!.inbox > 0 && <Badge tone="bad">{row!.inbox}</Badge>}
            </Link>
          ))}
        </nav>
        <div className="hidden border-t border-[var(--color-line)] px-4 py-3 text-xs text-[var(--color-muted)] md:block">
          <div className="truncate">{u.email}</div>
          {env.demoOffline && <Badge tone="warn" className="mt-2">DEMO_OFFLINE</Badge>}
          <form action={logout}><button className="mt-2 underline">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mb-4 flex justify-end empty:hidden"><JobTicker active={row!.active} /></div>
        {children}
      </main>
    </div>
  );
}
