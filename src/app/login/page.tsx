import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { demoLogin } from "@/lib/auth/demo-login";
import { supabaseServer } from "@/lib/supabase/server";
import Link from "next/link";
import { Card, CardBody, Input, Label } from "@/components/ui";
import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Submit } from "@/components/client";

async function magicLink(f: FormData) {
  "use server";
  const email = String(f.get("email") ?? "").trim();
  if (!email) return;
  const sb = await supabaseServer();
  await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${env.appUrl}/auth/callback` } });
  redirect("/login?sent=1");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  if (await getSessionUser()) redirect("/dashboard");
  const { sent } = await searchParams;
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-4 py-6">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Compintel home"><Wordmark /></Link>
        <ThemeToggle />
      </div>
      <div className="flex flex-1 flex-col justify-center py-10">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-muted)]">
          Point your OpenAI-style calls at Compintel, then own the model that runs them.
        </p>
        <Card className="mt-8">
          <CardBody className="space-y-6 p-6">
            {env.supabaseAuthEnabled && (
              <form action={magicLink} className="space-y-3">
                <div>
                  <Label htmlFor="email">Work email</Label>
                  <Input id="email" name="email" type="email" required placeholder="you@company.com" autoComplete="email" />
                </div>
                <Submit className="w-full">Email me a sign-in link</Submit>
                {sent && <p role="status" className="text-sm text-[var(--color-good)]">Check your inbox for the sign-in link.</p>}
              </form>
            )}
            {env.supabaseAuthEnabled && env.allowDevLogin && (
              <div className="flex items-center gap-3 text-xs text-[var(--color-muted)]"><span className="h-px flex-1 bg-[var(--color-line)]" />or<span className="h-px flex-1 bg-[var(--color-line)]" /></div>
            )}
            {env.allowDevLogin && (
              <form action={demoLogin} className="space-y-2">
                <input type="hidden" name="next" value="/dashboard" />
                <Submit variant={env.supabaseAuthEnabled ? "outline" : "default"} className="w-full">Continue as demo user</Submit>
                <p className="text-xs text-[var(--color-muted)]">Shared demo workspace with synthetic support tickets. No sign-up.</p>
              </form>
            )}
            {!env.supabaseAuthEnabled && !env.allowDevLogin && (
              <p className="text-sm text-[var(--color-bad)]">No sign-in method is configured. Set the Supabase env vars or ALLOW_DEV_LOGIN=true.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
