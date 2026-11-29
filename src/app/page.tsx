import Link from "next/link";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { demoLogin } from "@/lib/auth/demo-login";
import { loadRecordings } from "@/lib/services/demo";
import { snippets } from "@/lib/snippets";
import { buttonVariants } from "@/components/ui";
import { Submit } from "@/components/client";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

const STEPS = [
  { n: "1", title: "Capture", body: "Point your OpenAI-style calls at our gateway. One base-URL change. Every request becomes a redacted trace." },
  { n: "2", title: "Evaluate", body: "Traces and corrections become eval sets with graders that match your definition of right: schema, fields, regex, judge." },
  { n: "3", title: "Train & own", body: "Versioned datasets, held-out evals, LoRA fine-tunes on open weights. Export the weights and model card any time." },
  { n: "4", title: "Route & improve", body: "Each request goes to the cheapest model that clears your bar. Failures flow back, retrain, and the eval gate promotes only if better." },
];

export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");
  const rec = loadRecordings();
  const owned = rec?.runs.find((r) => r.label.startsWith("owned"));
  const api = rec?.runs.find((r) => !r.label.startsWith("owned") && !r.label.startsWith("untuned"));

  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
      <nav className="flex items-center justify-between py-5">
        <span className="text-sm font-semibold tracking-tight text-[var(--color-accent)]">Compintel</span>
        <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>Sign in</Link>
      </nav>

      <section className="pt-10 pb-14 sm:pt-16">
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Own your intelligence.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-[var(--color-muted)]">
          Your AI workflows already generate the data to train a better model than the one you rent. Compintel turns
          frontier-API traffic into evals, training data and a fine-tuned model you own, then routes each request to the
          cheapest model that clears your quality bar.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {env.allowDevLogin ? (
            <form action={demoLogin}>
              <input type="hidden" name="next" value="/demo" />
              <Submit size="lg">Open the live demo</Submit>
            </form>
          ) : null}
          <Link href="/login" className={buttonVariants({ variant: env.allowDevLogin ? "outline" : "default", size: "lg" })}>
            Sign in with email
          </Link>
        </div>
        {env.allowDevLogin && (
          <p className="mt-3 text-xs text-[var(--color-muted)]">The demo opens a shared sandbox with synthetic support tickets. No sign-up needed.</p>
        )}
      </section>

      {rec && owned && api && (
        <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-7">
          <div className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">Measured, not projected</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            A 4B model you own: {pct(owned.score)} vs {pct(api.score)} for a hosted API model
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--color-muted)]">
            Support-ticket triage, {owned.n} held-out tickets, every one of six fields must be right. One grader scores every model.
          </p>
          <div className="mt-5 -mx-1 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-[var(--color-line)] text-left text-xs text-[var(--color-muted)]">
                  <th className="px-1 py-2 font-medium">Model</th>
                  <th className="px-1 py-2 text-right font-medium">Fully correct</th>
                  <th className="px-1 py-2 text-right font-medium">Fields correct</th>
                  <th className="px-1 py-2 text-right font-medium">Cost / 1k</th>
                </tr>
              </thead>
              <tbody>
                {rec.runs.map((r) => (
                  <tr key={r.label} className="border-b border-[var(--color-line)] last:border-0">
                    <td className={`px-1 py-2.5 ${r === owned ? "font-medium" : ""}`}>{r.label}</td>
                    <td className={`num px-1 py-2.5 text-right ${r === owned ? "font-semibold text-[var(--color-good)]" : ""}`}>{pct(r.score)}</td>
                    <td className="num px-1 py-2.5 text-right">{r.mean_field_score != null ? pct(r.mean_field_score) : "–"}</td>
                    <td className="num px-1 py-2.5 text-right">{r.cost_per_1k != null ? `$${r.cost_per_1k.toFixed(3)}` : "self-hosted"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-[var(--color-muted)]">
            Real runs, recorded {rec.recorded_at.slice(0, 10)}. LoRA fine-tune of Qwen3-4B-Instruct (Apache-2.0) on 1,200
            examples on a free T4 GPU. Caveats: the tickets are synthetic and train/eval come from the same generator, so the
            owned score is a best case; real tickets will score lower. No eval ticket appears in training. The API baseline
            is Google&apos;s low-cost Flash-Lite tier, not a frontier model. API cost is at the paid list price.
          </p>
        </section>
      )}

      <section className="mt-14 grid gap-4 sm:grid-cols-2">
        {STEPS.map((s) => (
          <div key={s.n} className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5">
            <div className="flex items-center gap-3">
              <span className="num flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-sm font-semibold text-[var(--color-accent)]">{s.n}</span>
              <h3 className="font-semibold">{s.title}</h3>
            </div>
            <p className="mt-3 text-sm text-[var(--color-muted)]">{s.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-14 rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-5 sm:p-7">
        <h2 className="text-lg font-semibold tracking-tight">Adoption is one change: the base URL</h2>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-[var(--color-bg)] p-4 text-xs leading-relaxed">{snippets(env.appUrl).python}</pre>
      </section>

      <footer className="mt-14 text-xs text-[var(--color-muted)]">
        Compintel MVP. Every number on this site comes from a recorded run; simulated numbers in the demo are labelled SIMULATED.
      </footer>
    </main>
  );
}
