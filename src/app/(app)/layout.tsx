import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, clearDevSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { JobTicker } from "@/components/client";
import { Badge } from "@/components/ui";
import { AppNav } from "@/components/app-nav";
import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { SignOut } from "@phosphor-icons/react/dist/ssr";

async function logout() {
  "use server";
  await clearDevSession();
  if (env.supabaseAuthEnabled) await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const [row] = await db()<{ active: number; inbox: number }[]>`
    select (select count(*)::int from jobs where org_id = ${u.orgId} and status in ('queued','running')) active,
           (select count(*)::int from traces where org_id = ${u.orgId} and (status in ('validation_failed','fallback') or feedback = 'bad') and corrected_output is null) inbox`;
  return (
    <div className="flex min-h-[100dvh] flex-col md:flex-row">
      <aside className="border-b border-[var(--color-line)] bg-[var(--color-panel)] md:sticky md:top-0 md:flex md:h-[100dvh] md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-4 py-4 md:px-5 md:py-5">
          <Link href="/dashboard" aria-label="Compintel overview"><Wordmark sub /></Link>
          <ThemeToggle className="md:hidden" />
        </div>
        <AppNav inbox={row!.inbox} />
        <div className="mt-auto hidden border-t border-[var(--color-line)] px-4 py-4 md:block">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm">{u.email}</div>
              {env.demoOffline && <Badge tone="warn" className="mt-1.5">Offline demo</Badge>}
            </div>
            <ThemeToggle />
          </div>
          <form action={logout}>
            <button className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--color-muted)] hover:text-[var(--color-ink)]">
              <SignOut size={16} /> Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-9">
        <div className="mx-auto max-w-6xl">
          <div className="mb-4 flex justify-end empty:hidden"><JobTicker active={row!.active} /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
