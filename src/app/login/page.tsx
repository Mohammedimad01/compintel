import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getSessionUser, setDevSession } from "@/lib/auth/session";
import { resolveDemoUser } from "@/lib/services/orgs";
import { supabaseServer } from "@/lib/supabase/server";
import { Card, CardBody, Input, Label } from "@/components/ui";
import { Submit } from "@/components/client";

async function magicLink(f: FormData) {
  "use server";
  const email = String(f.get("email") ?? "").trim();
  if (!email) return;
  const sb = await supabaseServer();
  await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${env.appUrl}/auth/callback` } });
  redirect("/login?sent=1");
}

async function devLogin() {
  "use server";
  if (!env.allowDevLogin) throw new Error("dev login disabled");
  await setDevSession(await resolveDemoUser());
  redirect("/dashboard");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  if (await getSessionUser()) redirect("/dashboard");
  const { sent } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12">
      <div className="mb-8">
        <div className="text-sm font-semibold tracking-tight text-[var(--color-accent)]">Compintel</div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Own your intelligence.</h1>
        <p className="mt-2 text-sm text-[var(--color-muted)]">
          Point your OpenAI-style calls at us. We turn the traffic into evals and training data, fine-tune a model you own,
          and route each request to the cheapest model that clears your quality bar.
        </p>
      </div>
      <Card>
        <CardBody className="space-y-5">
          {env.supabaseAuthEnabled && (
            <form action={magicLink} className="space-y-3">
              <div>
                <Label htmlFor="email">Work email</Label>
                <Input id="email" name="email" type="email" required placeholder="you@company.com" />
              </div>
              <Submit className="w-full">Email me a magic link</Submit>
              {sent && <p className="text-sm text-[var(--color-good)]">Check your inbox for the sign-in link.</p>}
            </form>
          )}
          {env.allowDevLogin && (
            <form action={devLogin} className="space-y-2">
              <Submit variant={env.supabaseAuthEnabled ? "outline" : "default"} className="w-full">Continue as demo user</Submit>
              <p className="text-xs text-[var(--color-muted)]">Dev/demo login (ALLOW_DEV_LOGIN=true). Uses a shared demo organisation.</p>
            </form>
          )}
          {!env.supabaseAuthEnabled && !env.allowDevLogin && (
            <p className="text-sm text-[var(--color-bad)]">No sign-in method is configured. Set the Supabase env vars or ALLOW_DEV_LOGIN=true.</p>
          )}
        </CardBody>
      </Card>
    </main>
  );
}
