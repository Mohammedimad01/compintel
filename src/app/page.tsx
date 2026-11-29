import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight, ArrowUpRight, ArrowsClockwise, Coins, Cube, Exam, GitBranch, Path, Pulse, ShieldCheck, Warning, Lock,
} from "@phosphor-icons/react/dist/ssr";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { demoLogin } from "@/lib/auth/demo-login";
import { loadRecordings } from "@/lib/services/demo";
import { snippets } from "@/lib/snippets";
import { buttonVariants } from "@/components/ui";
import { Submit } from "@/components/client";
import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { FOUNDERS, WHY_US } from "@/content/founders";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const REPO = "https://github.com/Mohammedimad01/compintel/blob/claude/friendly-einstein-kw1x5r";
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

function DemoButton({ size = "lg" as "md" | "lg", variant = "accent" as "accent" | "default" }) {
  if (!env.allowDevLogin) {
    return <Link href="/login" className={buttonVariants({ size, variant })}>Sign in</Link>;
  }
  return (
    <form action={demoLogin}>
      <input type="hidden" name="next" value="/demo" />
      <Submit size={size} variant={variant}>Open live demo <ArrowRight size={16} weight="bold" /></Submit>
    </form>
  );
}

function Shot({ name, alt, width, height, className, priority }: { name: string; alt: string; width: number; height: number; className?: string; priority?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] shadow-soft", className)}>
      <Image src={`/screens/${name}-light.png`} alt={alt} width={width} height={height} priority={priority} className="only-light h-auto w-full" sizes="(min-width: 1024px) 600px, 100vw" />
      <Image src={`/screens/${name}-dark.png`} alt={alt} width={width} height={height} priority={priority} className="only-dark h-auto w-full" sizes="(min-width: 1024px) 600px, 100vw" />
    </div>
  );
}

const SECTION = "mx-auto max-w-6xl px-4 sm:px-6";

export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");
  const rec = loadRecordings();
  const owned = rec?.runs.find((r) => r.label.startsWith("owned"));
  const base = rec?.runs.find((r) => r.label.startsWith("untuned"));
  const api = rec?.runs.find((r) => r !== owned && r !== base);
  const founders = FOUNDERS.filter((f) => f.name.trim());

  const yc: { q: string; a: React.ReactNode }[] = [
    { q: "Describe Compintel in one line.", a: "Own the model that runs your AI features." },
    {
      q: "What are you making?",
      a: "An OpenAI-compatible gateway. Teams change one base URL; we capture every request, turn the traffic and their corrections into evals and training data, LoRA fine-tune a small open model they own, and route each request to the cheapest model that passes their eval. A gate blocks any retrain that scores worse than the model in production.",
    },
    {
      q: "Why now?",
      a: <>Open-weight models are now competitive with frontier models on meaningful benchmarks (YC&apos;s Winter 2027 Request for Startups, &quot;Own Your Intelligence&quot;), and LoRA fine-tuning is cheap enough to run on a free GPU. Our own run took a 4B model from {base ? pct(base.score) : "19.3%"} to {owned ? pct(owned.score) : "99.0%"} on a free T4.</>,
    },
    {
      q: "How do you know people need it?",
      a: "Honestly: not from customers yet. The signals are indirect. YC asked for this category, OpenPipe and Predibase were both acquired in 2025, and OpenAI ships its own distillation. Next we run 20 interviews with teams running LLM features in production and a concierge run on one company's real logs. We will publish whatever that shows.",
    },
    {
      q: "Who are your competitors, and what do you understand that they don't?",
      a: "Lab distillation (OpenAI stored completions), model routers (Martian, Not Diamond) and fine-tuning platforms (OpenPipe, Predibase). Our view: the durable asset is the company's eval set and corrections, not any one set of weights. Weights get retrained on every new base model; the eval decides what ships. Labs cannot sell exportable weights without undercutting their own API, which is our opening.",
    },
    {
      q: "How will you make money?",
      a: "Hypothesis, not yet tested with buyers: a platform fee per owned task plus usage, priced well below the API spend it replaces. The savings page shows each customer the break-even volume, because a dedicated GPU is a fixed cost and owning only pays above a certain traffic level.",
    },
    {
      q: "How far along are you?",
      a: "The full loop is live: capture, evals with five grader types, datasets with leakage checks, fine-tune jobs, the eval gate, routing with fallback, a failure inbox, weight export and a savings model. A real benchmark run is recorded, there are 36 automated tests and CI, and it is deployed. No users yet.",
    },
    {
      q: "What is the biggest risk?",
      a: "That the 99% does not hold on real traffic. Our eval data is synthetic and train and eval come from the same generator, so it is a best case. The first concierge run on real logs answers this.",
    },
    ...(WHY_US.trim() ? [{ q: "Why did you pick this idea?", a: WHY_US }] : []),
  ];

  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-[color-mix(in_oklab,var(--color-bg)_85%,transparent)] backdrop-blur">
        <div className={cn(SECTION, "flex h-16 items-center justify-between gap-4")}>
          <Link href="/" aria-label="Compintel home"><Wordmark /></Link>
          <nav aria-label="Sections" className="hidden items-center gap-1 text-sm text-[var(--color-muted)] lg:flex">
            {[["#results", "Results"], ["#how", "How it works"], ["#compare", "Compare"], ["#yc", "YC answers"]].map(([h, l]) => (
              <a key={h} href={h} className="rounded-lg px-3 py-2 transition-colors hover:bg-[var(--color-panel-2)] hover:text-[var(--color-ink)]">{l}</a>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>Sign in</Link>
            <div className="hidden sm:block"><DemoButton size="md" /></div>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className={cn(SECTION, "grid items-center gap-12 pt-14 pb-20 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-14")}>
          <div>
            <h1 className="text-4xl font-semibold leading-[1.06] tracking-tighter sm:text-5xl lg:text-[50px]">
              Stop renting the model that runs your product.
            </h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-[var(--color-muted)]">
              Compintel turns your AI traffic into evals and training data, then fine-tunes a smaller model you own.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <DemoButton />
              <a href="#results" className={buttonVariants({ variant: "outline", size: "lg" })}>See the results</a>
            </div>
          </div>
          <figure>
            <Shot name="demo" alt="The Compintel demo: capture, evaluate and train steps beside a scoreboard comparing the frontier model, the untuned base and three owned model versions" width={2560} height={1640} priority />
            <figcaption className="mt-3 text-xs text-[var(--color-muted)]">The live demo. Its scores come from offline stand-in models and are labelled simulated in the app.</figcaption>
          </figure>
        </section>

        {/* Problem */}
        <section className="border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(SECTION, "grid gap-10 py-20 lg:grid-cols-[1fr_1.2fr] lg:gap-16")}>
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Most AI features run on rented intelligence.</h2>
              <p className="mt-4 max-w-[52ch] leading-relaxed text-[var(--color-muted)]">
                The traffic is yours. The corrections are yours. The model that learns from them belongs to someone else.
              </p>
            </div>
            <ul className="grid gap-6">
              {[
                { Icon: Coins, t: "The bill grows with your success", d: "Every request to a frontier API is paid at frontier prices, even the narrow, repetitive ones a small model could handle." },
                { Icon: Warning, t: "The model can change under you", d: "Providers update and retire models on their own schedule. A prompt that worked last month can quietly get worse." },
                { Icon: Lock, t: "Your data improves a model you don't keep", d: "Months of production traffic and expert corrections never become an asset you can take with you." },
              ].map(({ Icon, t, d }) => (
                <li key={t} className="flex gap-4">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent)]"><Icon size={20} /></span>
                  <div>
                    <h3 className="font-semibold">{t}</h3>
                    <p className="mt-1 max-w-[60ch] text-[15px] leading-relaxed text-[var(--color-muted)]">{d}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Proof */}
        {rec && owned && api && base && (
          <section id="results" className={cn(SECTION, "scroll-mt-20 py-20")}>
            <div className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--color-accent)]">Measured, not projected</div>
            <h2 className="mt-3 max-w-[32ch] text-3xl font-semibold tracking-tight sm:text-4xl">A 4B model we fine-tuned beat a hosted API model on the same task.</h2>
            <p className="mt-4 max-w-[64ch] leading-relaxed text-[var(--color-muted)]">
              Support-ticket triage. {owned.n} held-out tickets, all six fields must be correct, one grader for every model.
            </p>
            <div className="mt-12 grid gap-10 border-t border-[var(--color-line)] pt-10 md:grid-cols-[1.4fr_1fr_1fr]">
              <div>
                <div className="num text-6xl font-semibold tracking-tighter text-[var(--color-accent)] sm:text-7xl">{pct(owned.score)}</div>
                <div className="mt-3 font-medium">Qwen3-4B, fine-tuned and owned</div>
                <div className="mt-1 text-sm text-[var(--color-muted)]">LoRA on 1,200 examples, free T4 GPU, Apache-2.0 weights</div>
              </div>
              <div>
                <div className="num text-5xl font-semibold tracking-tighter">{pct(api.score)}</div>
                <div className="mt-3 font-medium">Gemini 3.1 Flash-Lite</div>
                <div className="mt-1 text-sm text-[var(--color-muted)]">Hosted API, ${api.cost_per_1k?.toFixed(2)} per 1k requests at list price</div>
              </div>
              <div>
                <div className="num text-5xl font-semibold tracking-tighter text-[var(--color-muted)]">{pct(base.score)}</div>
                <div className="mt-3 font-medium">Same 4B model, untuned</div>
                <div className="mt-1 text-sm text-[var(--color-muted)]">What fine-tuning added</div>
              </div>
            </div>
            <div className="mt-10 rounded-xl border border-[var(--color-warn-soft)] bg-[var(--color-warn-soft)] p-5 text-sm leading-relaxed">
              <div className="flex items-center gap-2 font-medium text-[var(--color-warn)]"><Warning size={18} /> Read this before quoting the numbers</div>
              <p className="mt-2 max-w-[90ch] text-[var(--color-ink)]">
                The tickets are synthetic and training and evaluation come from the same generator, so {pct(owned.score)} is a best case. Real traffic will score lower.
                No evaluation ticket appears in training. Flash-Lite is Google&apos;s low-cost model, not its frontier model; the frontier model&apos;s free tier allows only 20 requests a day.
                Recorded {rec.recorded_at.slice(0, 10)}.{" "}
                <a href={`${REPO}/docs/M0_RESULTS.md`} className="font-medium underline underline-offset-2" target="_blank" rel="noreferrer">Full results and failure samples</a>
              </p>
            </div>
          </section>
        )}

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(SECTION, "grid gap-12 py-20 lg:grid-cols-[0.9fr_1.4fr]")}>
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">One loop that keeps improving.</h2>
              <p className="mt-4 max-w-[44ch] leading-relaxed text-[var(--color-muted)]">Adoption is a base-URL change. Everything after that runs on your own traffic.</p>
              <pre className="mt-8 hidden overflow-x-auto rounded-xl border border-[var(--color-line)] bg-[var(--color-panel-2)] p-4 text-[12px] leading-relaxed lg:block">{snippets(env.appUrl).python.split("\n").slice(3, 8).join("\n")}</pre>
            </div>
            <ol className="relative grid gap-8 border-l border-[var(--color-line-strong)] pl-8">
              {[
                { Icon: Pulse, t: "Capture", d: "Every request through the gateway becomes a trace. Emails and phone numbers are redacted before storage." },
                { Icon: Exam, t: "Evaluate", d: "Traces and corrections become an eval set with graders for your definition of right: JSON fields, regex, numbers or an LLM judge." },
                { Icon: Cube, t: "Train", d: "Versioned datasets hold out every eval item and check for near-duplicates, then LoRA fine-tune an open model." },
                { Icon: ShieldCheck, t: "Gate", d: "A new version ships only if it beats the model in production on your eval. Otherwise nothing changes." },
                { Icon: Path, t: "Route", d: "Each request goes to the owned model, with automatic fallback to the frontier model on invalid output." },
                { Icon: ArrowsClockwise, t: "Improve", d: "Failures land in an inbox, corrections feed the next dataset, and the same eval carries forward to each new base model." },
              ].map(({ Icon, t, d }) => (
                <li key={t} className="relative">
                  <span className="absolute -left-[49px] flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-line-strong)] bg-[var(--color-panel)] text-[var(--color-accent)]"><Icon size={16} weight="bold" /></span>
                  <h3 className="text-lg font-semibold">{t}</h3>
                  <p className="mt-1 max-w-[58ch] text-[15px] leading-relaxed text-[var(--color-muted)]">{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Why now */}
        <section className={cn(SECTION, "py-20")}>
          <h2 className="max-w-[24ch] text-3xl font-semibold tracking-tight sm:text-4xl">Why this is possible now, and wasn&apos;t two years ago.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-xl bg-[var(--color-accent-soft)] p-7">
              <h3 className="text-lg font-semibold">Open weights caught up</h3>
              <p className="mt-2 leading-relaxed text-[var(--color-muted)]">
                YC&apos;s Winter 2027 Request for Startups, &quot;Own Your Intelligence&quot;, argues that open-weight models are now competitive with the top frontier models on meaningful benchmarks.
              </p>
              <a href="https://www.ycombinator.com/rfs" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--color-accent)] underline-offset-2 hover:underline">YC Requests for Startups <ArrowUpRight size={14} /></a>
            </div>
            <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-7">
              <h3 className="text-lg font-semibold">Fine-tuning got cheap</h3>
              <p className="mt-2 leading-relaxed text-[var(--color-muted)]">
                Our run fine-tuned a 4B model on a free Colab T4 GPU. The adapter is a few megabytes and the base weights are Apache-2.0, so the result is yours to run anywhere.
              </p>
              <a href={`${REPO}/docs/M0_RESULTS.md`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--color-accent)] underline-offset-2 hover:underline">Run details <ArrowUpRight size={14} /></a>
            </div>
          </div>
        </section>

        {/* Competition */}
        <section id="compare" className="scroll-mt-20 border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(SECTION, "py-20")}>
            <h2 className="max-w-[26ch] text-3xl font-semibold tracking-tight sm:text-4xl">The alternatives, and where we differ.</h2>
            <p className="mt-4 max-w-[64ch] leading-relaxed text-[var(--color-muted)]">
              The demand is real: two fine-tuning companies were acquired in 2025. Our bet is that the eval set is the asset, and the weights should be yours.
            </p>
            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[15px]">
                <thead>
                  <tr className="text-sm text-[var(--color-muted)]">
                    <th className="w-[26%] pb-3 font-medium">Approach</th>
                    <th className="w-[32%] pb-3 font-medium">Good at</th>
                    <th className="pb-3 font-medium">Where Compintel differs</th>
                  </tr>
                </thead>
                <tbody className="align-top">
                  {[
                    { a: "Lab distillation", ex: "OpenAI stored completions", g: "Turning frontier outputs into a cheaper model from the same lab.", d: "The fine-tune stays on the lab's platform. We export open weights you can run anywhere." },
                    { a: "Model routers", ex: "Martian, Not Diamond", g: "Choosing the best rented model for each request.", d: "Routers don't train anything. We route to a model trained on your traffic and owned by you." },
                    { a: "Fine-tuning platforms", ex: "OpenPipe, Predibase (both acquired in 2025)", g: "Distilling and serving smaller models.", d: "Every retrain must pass your eval before it ships, and the same eval carries over to each new base model." },
                  ].map((r) => (
                    <tr key={r.a} className="border-t border-[var(--color-line)]">
                      <td className="py-5 pr-6"><div className="font-semibold">{r.a}</div><div className="mt-0.5 text-sm text-[var(--color-muted)]">{r.ex}</div></td>
                      <td className="py-5 pr-6 text-[var(--color-muted)]">{r.g}</td>
                      <td className="py-5">{r.d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Progress */}
        <section className={cn(SECTION, "py-20")}>
          <h2 className="max-w-[24ch] text-3xl font-semibold tracking-tight sm:text-4xl">What exists today.</h2>
          <div className="mt-10 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
            <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] p-7">
              <h3 className="text-lg font-semibold">The whole loop, live and testable</h3>
              <p className="mt-2 max-w-[56ch] leading-relaxed text-[var(--color-muted)]">
                Gateway with streaming and redaction, five grader types, datasets with leakage checks, fine-tune jobs, the eval gate, routing with fallback, a failure inbox, weight export and a savings model.
              </p>
              <div className="mt-6"><DemoButton size="md" variant="default" /></div>
            </div>
            <div className="grid gap-5">
              <div className="rounded-xl bg-[var(--color-panel-2)] p-7">
                <GitBranch size={22} className="text-[var(--color-accent)]" />
                <h3 className="mt-3 text-lg font-semibold">Tested and recorded</h3>
                <p className="mt-1 leading-relaxed text-[var(--color-muted)]">36 automated tests with CI, tenant isolation enforced by row-level security, and a real benchmark run with raw outputs in the repo.</p>
              </div>
              <div className="rounded-xl border border-dashed border-[var(--color-line-strong)] p-7">
                <h3 className="text-lg font-semibold">Not yet</h3>
                <p className="mt-1 leading-relaxed text-[var(--color-muted)]">Customers. The next milestone is one company&apos;s real logs through the same benchmark.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Open questions */}
        <section className="border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(SECTION, "py-20")}>
            <div className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--color-accent)]">Open questions</div>
            <h2 className="mt-3 max-w-[26ch] text-3xl font-semibold tracking-tight sm:text-4xl">What has to be true, and how we will find out.</h2>
            <div className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-3">
              {[
                { b: "Teams will let a startup train on their production traffic.", t: "At least 8 of 20 engineering leads describe a recent, costly incident with a rented model." },
                { b: "An owned model matches the frontier model on real data.", t: "Within 2 points of their current model on their own eval, for 2 of 3 concierge runs." },
                { b: "Ownership is worth paying for, not just cheaper tokens.", t: "At least one paid pilot, or three signed letters of intent." },
              ].map((x, i) => (
                <div key={x.b} className="border-t-2 border-[var(--color-accent)] pt-5">
                  <div className="num text-sm font-medium text-[var(--color-muted)]">Assumption {i + 1}</div>
                  <p className="mt-2 font-semibold leading-snug">{x.b}</p>
                  <p className="mt-3 text-[15px] leading-relaxed text-[var(--color-muted)]"><span className="font-medium text-[var(--color-ink)]">Proceed if: </span>{x.t}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Founders (only when provided) */}
        {founders.length > 0 && (
          <section className={cn(SECTION, "py-20")}>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Who is building it.</h2>
            <div className="mt-10 grid gap-8 md:grid-cols-2">
              {founders.map((f) => (
                <div key={f.name}>
                  <div className="text-lg font-semibold">{f.link ? <a href={f.link} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{f.name}</a> : f.name}</div>
                  <div className="text-sm text-[var(--color-muted)]">{f.role}</div>
                  <p className="mt-3 max-w-[60ch] leading-relaxed">{f.bio}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* YC answers */}
        <section id="yc" className={cn(SECTION, "scroll-mt-20 py-20")}>
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.5fr]">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">The YC questions, answered plainly.</h2>
              <p className="mt-4 max-w-[40ch] leading-relaxed text-[var(--color-muted)]">Including the ones where the honest answer is &quot;not yet&quot;.</p>
            </div>
            <div className="divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
              {yc.map((x, i) => (
                <details key={x.q} className="group py-1" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                    {x.q}
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-line-strong)] text-[var(--color-muted)] transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-[70ch] pb-5 leading-relaxed text-[var(--color-muted)]">{x.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className={cn(SECTION, "pb-24")}>
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-[var(--color-line)] bg-[var(--color-accent-soft)] px-8 py-12 md:flex-row md:items-center md:px-12">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">See the loop run in three minutes.</h2>
              <p className="mt-2 max-w-[52ch] text-[var(--color-muted)]">Seven steps on synthetic support tickets, from first request to a promoted model you own.</p>
            </div>
            <DemoButton />
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--color-line)]">
        <div className={cn(SECTION, "flex flex-col gap-4 py-8 text-sm text-[var(--color-muted)] sm:flex-row sm:items-center sm:justify-between")}>
          <Wordmark />
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <a href={`${REPO}/docs/M0_RESULTS.md`} target="_blank" rel="noreferrer" className="hover:text-[var(--color-ink)]">Benchmark</a>
            <a href={`${REPO}/docs/YC_EVALUATION.md`} target="_blank" rel="noreferrer" className="hover:text-[var(--color-ink)]">Evaluation</a>
            <a href={`${REPO}/docs/DECISIONS.md`} target="_blank" rel="noreferrer" className="hover:text-[var(--color-ink)]">Decisions log</a>
            <Link href="/login" className="hover:text-[var(--color-ink)]">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
