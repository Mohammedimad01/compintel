import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight, ArrowUpRight, ArrowsClockwise, Check, Coins, Cube, Exam, Export, GitBranch, Lock, Path, Pulse,
  ShieldCheck, Warning,
} from "@phosphor-icons/react/dist/ssr";
import { env } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { demoLogin } from "@/lib/auth/demo-login";
import { loadRecordings } from "@/lib/services/demo";
import { snippets } from "@/lib/snippets";
import { buttonVariants } from "@/components/ui";
import { Submit } from "@/components/client";
import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { FOUNDERS } from "@/content/founders";
import { COMPUTE_NOTE, PLANS } from "@/content/pricing";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const REPO = "https://github.com/Mohammedimad01/compintel";
const DOC = `${REPO}/blob/claude/friendly-einstein-kw1x5r/docs`;
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const WRAP = "mx-auto max-w-6xl px-4 sm:px-6";

function DemoButton({ size = "lg", variant = "accent" }: { size?: "md" | "lg"; variant?: "accent" | "default" | "outline" }) {
  if (!env.allowDevLogin) return <Link href="/login" className={buttonVariants({ size, variant })}>Start free</Link>;
  return (
    <form action={demoLogin}>
      <input type="hidden" name="next" value="/demo" />
      <Submit size={size} variant={variant}>Open live demo <ArrowRight size={16} weight="bold" /></Submit>
    </form>
  );
}

function Shot({ name, alt, priority }: { name: string; alt: string; priority?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] shadow-[0_30px_60px_-12px_hsl(var(--shadow-tint)/0.25),0_18px_36px_-18px_hsl(var(--shadow-tint)/0.3)]">
      <Image src={`/screens/${name}-light.png`} alt={alt} width={2560} height={1640} priority={priority} className="only-light h-auto w-full" sizes="(min-width: 1024px) 640px, 100vw" />
      <Image src={`/screens/${name}-dark.png`} alt={alt} width={2560} height={1640} priority={priority} className="only-dark h-auto w-full" sizes="(min-width: 1024px) 640px, 100vw" />
    </div>
  );
}

function SectionTitle({ title, body, className }: { title: string; body?: string; className?: string }) {
  return (
    <div className={className}>
      <h2 className="max-w-[24ch] text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.1]">{title}</h2>
      {body && <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-[var(--color-muted)]">{body}</p>}
    </div>
  );
}

export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");
  const rec = loadRecordings();
  const owned = rec?.runs.find((r) => r.label.startsWith("owned"));
  const base = rec?.runs.find((r) => r.label.startsWith("untuned"));
  const api = rec?.runs.find((r) => r !== owned && r !== base);
  const founders = FOUNDERS.filter((f) => f.name.trim());
  const code = snippets(env.appUrl).python;

  const faq: { q: string; a: string }[] = [
    { q: "What does Compintel do?", a: "It sits between your app and your model provider. It records the traffic, turns it and your team's corrections into evals and training data, fine-tunes a smaller open model that you own, and routes each request to the cheapest model that passes your eval." },
    { q: "How do I start?", a: "Change the base URL and API key in your existing OpenAI SDK client. Requests keep going to your current model while Compintel captures them, so nothing changes for your users on day one." },
    { q: "Who owns the fine-tuned model?", a: "You do. Fine-tunes use open-weight base models with permissive licences (for example Qwen3 under Apache-2.0), and you can export the adapter weights and a model card at any time." },
    { q: "What if the owned model gets something wrong?", a: "Two safeguards. A new version only ships if it beats the current one on your eval. In production, an answer that fails validation falls back to your frontier model automatically, and the failure lands in an inbox for correction." },
    { q: "How is my data protected?", a: "Emails and phone numbers are redacted before anything is stored, every workspace is isolated by row-level security in the database, and provider keys you bring are encrypted at rest." },
    { q: "Which providers do you support?", a: "Any OpenAI-compatible API for inference, including OpenAI, Google Gemini, Together AI and Fireworks. Fine-tuning runs on Together AI today, or on your own GPUs." },
    { q: "Is it ready for production?", a: "It is early. The full loop runs end to end and is covered by automated tests, and we are looking for first design partners with one high-volume AI workflow to move onto a model they own." },
  ];

  return (
    <div className="min-h-[100dvh] overflow-x-clip">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--color-line)] bg-[color-mix(in_oklab,var(--color-bg)_82%,transparent)] backdrop-blur-md">
        <div className={cn(WRAP, "flex h-16 items-center justify-between gap-4")}>
          <Link href="/" aria-label="Compintel home"><Logo height={20} /></Link>
          <nav aria-label="Sections" className="hidden items-center gap-1 text-[15px] font-medium text-[var(--color-ink)] lg:flex">
            {[["#product", "Product"], ["#developers", "Developers"], ["#results", "Results"], ["#pricing", "Pricing"], ["#faq", "FAQ"]].map(([h, l]) => (
              <a key={h} href={h} className="rounded-lg px-3 py-2 transition-colors hover:bg-[var(--color-panel-2)]">{l}</a>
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
        <section className="relative">
          <div aria-hidden className="hero-gradient pointer-events-none absolute -top-40 left-0 right-0 h-[620px] origin-top-left -skew-y-[8deg] opacity-95 [mask-image:linear-gradient(90deg,transparent_0%,rgba(0,0,0,.25)_30%,#000_55%)]" />
          <div className={cn(WRAP, "relative grid items-center gap-12 pt-16 pb-16 md:pt-24 lg:grid-cols-[1fr_1.1fr] lg:gap-10 lg:pb-24")}>
            <div>
              <h1 className="text-[42px] font-semibold leading-[1.04] tracking-tighter sm:text-6xl lg:text-[64px]">
                Own the model that runs your AI features.
              </h1>
              <p className="mt-6 max-w-[44ch] text-lg leading-relaxed text-[var(--color-muted)] sm:text-xl">
                Compintel turns your AI traffic into evals and training data, then fine-tunes a smaller model you own.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <DemoButton />
                <a href="#pricing" className={buttonVariants({ variant: "outline", size: "lg" })}>See pricing</a>
              </div>
            </div>
            <figure className="lg:translate-x-6">
              <Shot name="demo" priority alt="The Compintel demo: capture, evaluate and train steps beside a scoreboard comparing the frontier model, the untuned base and owned model versions" />
              <figcaption className="mt-3 text-xs text-[var(--color-muted)]">The live demo. Its scores come from offline stand-in models and are labelled simulated in the app.</figcaption>
            </figure>
          </div>
        </section>

        {/* Results band */}
        {rec && owned && api && base && (
          <section id="results" className="scroll-mt-20 border-y border-[var(--color-line)] bg-[var(--color-panel)]">
            <div className={cn(WRAP, "py-20")}>
              <div className="text-sm font-semibold text-[var(--color-accent)]">Measured, not projected</div>
              <SectionTitle className="mt-2" title="A 4B model we fine-tuned beat a hosted API model on the same task." body={`Support-ticket triage. ${owned.n} held-out tickets, every one of six fields must be correct, one grader for every model.`} />
              <div className="mt-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
                <div className="border-l-2 border-[var(--color-accent)] pl-6">
                  <div className="num text-6xl font-semibold tracking-tighter text-[var(--color-accent)] sm:text-7xl">{pct(owned.score)}</div>
                  <div className="mt-3 font-semibold">Qwen3-4B, fine-tuned and owned</div>
                  <div className="mt-1 text-sm text-[var(--color-muted)]">LoRA on 1,200 examples, free T4 GPU, Apache-2.0 weights</div>
                </div>
                <div className="border-l border-[var(--color-line-strong)] pl-6">
                  <div className="num text-5xl font-semibold tracking-tighter">{pct(api.score)}</div>
                  <div className="mt-3 font-semibold">Gemini 3.1 Flash-Lite</div>
                  <div className="mt-1 text-sm text-[var(--color-muted)]">Hosted API, ${api.cost_per_1k?.toFixed(2)} per 1,000 requests at list price</div>
                </div>
                <div className="border-l border-[var(--color-line-strong)] pl-6">
                  <div className="num text-5xl font-semibold tracking-tighter text-[var(--color-muted)]">{pct(base.score)}</div>
                  <div className="mt-3 font-semibold">Same 4B model, untuned</div>
                  <div className="mt-1 text-sm text-[var(--color-muted)]">The gap fine-tuning closed</div>
                </div>
              </div>
              <div className="mt-12 flex gap-3 rounded-xl bg-[var(--color-warn-soft)] p-5 text-sm leading-relaxed">
                <Warning size={20} className="mt-0.5 shrink-0 text-[var(--color-warn)]" />
                <p className="max-w-[95ch]">
                  <span className="font-semibold">Read before quoting. </span>
                  The tickets are synthetic and training and evaluation come from the same generator, so {pct(owned.score)} is a best case; real traffic will score lower.
                  No evaluation ticket appears in training. Flash-Lite is Google&apos;s low-cost model, not its frontier model. Recorded {rec.recorded_at.slice(0, 10)}.{" "}
                  <a href={`${DOC}/M0_RESULTS.md`} className="font-semibold underline underline-offset-2" target="_blank" rel="noreferrer">Full results</a>
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Problem */}
        <section className={cn(WRAP, "grid gap-12 py-24 lg:grid-cols-[1fr_1.15fr] lg:gap-16")}>
          <SectionTitle title="Most AI features run on rented intelligence." body="The traffic is yours. The corrections are yours. The model that learns from them belongs to someone else." />
          <ul className="grid gap-7">
            {[
              { Icon: Coins, t: "The bill grows with your success", d: "Every request to a frontier API is paid at frontier prices, even the narrow, repetitive ones a small model could handle." },
              { Icon: Warning, t: "The model can change under you", d: "Providers update and retire models on their own schedule. A prompt that worked last month can quietly get worse." },
              { Icon: Lock, t: "Your data improves a model you don't keep", d: "Months of production traffic and expert corrections never become an asset you can take with you." },
            ].map(({ Icon, t, d }) => (
              <li key={t} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-accent)]"><Icon size={22} /></span>
                <div>
                  <h3 className="text-lg font-semibold">{t}</h3>
                  <p className="mt-1 max-w-[58ch] leading-relaxed text-[var(--color-muted)]">{d}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Product: the loop as a bento */}
        <section id="product" className="scroll-mt-20 border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(WRAP, "py-24")}>
            <SectionTitle title="One loop, from first request to a model you own." body="Adoption is a base-URL change. Everything after that runs on your own traffic." />
            <div className="mt-12 grid gap-4 md:grid-cols-6">
              {[
                { Icon: Pulse, t: "Capture", d: "Every request through the gateway becomes a trace, with emails and phone numbers redacted before storage.", span: "md:col-span-4", tone: "bg-[var(--color-accent-soft)]" },
                { Icon: Exam, t: "Evaluate", d: "Traces and corrections become an eval set, scored by graders for JSON fields, regex, numbers or an LLM judge.", span: "md:col-span-2", tone: "bg-[var(--color-panel-2)]" },
                { Icon: Cube, t: "Train", d: "Versioned datasets hold out every eval item and drop near-duplicates, then LoRA fine-tune an open model.", span: "md:col-span-2", tone: "bg-[var(--color-panel-2)]" },
                { Icon: ShieldCheck, t: "Gate", d: "A new version ships only if it beats the model in production on your eval.", span: "md:col-span-2", tone: "bg-[var(--color-panel-2)]" },
                { Icon: Path, t: "Route", d: "Requests go to the owned model, with automatic fallback to your frontier model on invalid output.", span: "md:col-span-2", tone: "bg-[var(--color-panel-2)]" },
                { Icon: ArrowsClockwise, t: "Improve and carry forward", d: "Failures land in an inbox, corrections feed the next dataset, and the same eval moves with you to each new base model.", span: "md:col-span-4", tone: "bg-[var(--color-panel-2)]" },
                { Icon: Export, t: "Export", d: "Download adapter weights and a model card whenever you want.", span: "md:col-span-2", tone: "bg-[var(--color-accent-soft)]" },
              ].map(({ Icon, t, d, span, tone }) => (
                <div key={t} className={cn("rounded-2xl p-7", span, tone)}>
                  <Icon size={26} className="text-[var(--color-accent)]" />
                  <h3 className="mt-5 text-xl font-semibold tracking-tight">{t}</h3>
                  <p className="mt-2 max-w-[52ch] leading-relaxed text-[var(--color-muted)]">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Developers (always dark, like a terminal) */}
        <section id="developers" className="scroll-mt-20 bg-[#0a2540] text-[#e7ecf3]">
          <div className={cn(WRAP, "grid items-center gap-12 py-24 lg:grid-cols-[0.8fr_1.3fr]")}>
            <div>
              <h2 className="max-w-[20ch] text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.1]">Keep your SDK. Change one line.</h2>
              <p className="mt-4 max-w-[50ch] text-lg leading-relaxed text-[#a9b8cc]">The gateway speaks the OpenAI chat completions API, including streaming, so existing clients work unchanged.</p>
              <ul className="mt-8 grid gap-3 text-[15px]">
                {["OpenAI-compatible, with streaming", "Per-task routing: frontier, owned, canary or fallback", "Feedback API for corrections from your own tools", "Trace ID on every response header"].map((x) => (
                  <li key={x} className="flex items-center gap-3"><Check size={18} weight="bold" className="text-[#8f88ff]" />{x}</li>
                ))}
              </ul>
            </div>
            <div className="overflow-hidden rounded-xl border border-[#1d3a5f] bg-[#061a30] shadow-[0_30px_60px_-20px_rgba(0,0,0,.6)]">
              <div className="flex items-center justify-between border-b border-[#1d3a5f] px-4 py-2.5 text-xs text-[#8ea3bd]"><span>app.py</span><span>Python</span></div>
              <pre className="overflow-x-auto p-5 text-[12.5px] leading-relaxed text-[#d6e2f0]">{code}</pre>
            </div>
          </div>
        </section>

        {/* Why now */}
        <section className={cn(WRAP, "py-24")}>
          <SectionTitle title="Why this works now." />
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl bg-[var(--color-accent-soft)] p-8">
              <h3 className="text-xl font-semibold">Open models are good enough to own</h3>
              <p className="mt-2 leading-relaxed text-[var(--color-muted)]">Capable open-weight models now ship under permissive licences. Qwen3-4B, the model in our benchmark, is Apache-2.0, so the fine-tuned result is yours to run anywhere.</p>
            </div>
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-panel)] p-8">
              <h3 className="text-xl font-semibold">Fine-tuning is cheap</h3>
              <p className="mt-2 leading-relaxed text-[var(--color-muted)]">Our benchmark fine-tune ran on a free Colab T4 GPU. On a hosted provider, LoRA training for a 4B model costs cents per million tokens.</p>
              <a href={`${DOC}/M0_RESULTS.md`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[var(--color-accent)] hover:underline">Run details <ArrowUpRight size={14} /></a>
            </div>
          </div>
        </section>

        {/* Compare */}
        <section id="compare" className="scroll-mt-20 border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(WRAP, "py-24")}>
            <SectionTitle title="How Compintel compares." body="We treat your eval set as the asset, and the weights as yours." />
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
                    { a: "Lab distillation", ex: "e.g. OpenAI stored completions", g: "Turning frontier outputs into a cheaper model from the same lab.", d: "The fine-tune stays on the lab's platform. We export open weights you can run anywhere." },
                    { a: "Model routers", ex: "e.g. Martian, Not Diamond", g: "Choosing the best rented model for each request.", d: "Routers don't train anything. We route to a model trained on your traffic and owned by you." },
                    { a: "Fine-tuning platforms", ex: "e.g. OpenPipe, Predibase", g: "Distilling and serving smaller models.", d: "Every retrain must pass your eval before it ships, and the same eval carries over to each new base model." },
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

        {/* Pricing */}
        <section id="pricing" className={cn(WRAP, "scroll-mt-20 py-24")}>
          <SectionTitle title="Simple pricing. Compute at cost." body="Start free with one workflow. Pay when an owned model is doing real work for you." />
          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {PLANS.map((p) => (
              <div key={p.name} className={cn("flex flex-col rounded-2xl border p-7", p.featured ? "border-[var(--color-accent)] bg-[var(--color-panel)] shadow-[0_20px_40px_-20px_hsl(var(--shadow-tint)/0.35)]" : "border-[var(--color-line)] bg-[var(--color-panel)]")}>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  {p.featured && <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-accent)]">Most teams</span>}
                </div>
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="num text-4xl font-semibold tracking-tight">{p.price}</span>
                  {p.cadence && <span className="text-sm text-[var(--color-muted)]">{p.cadence}</span>}
                </div>
                <p className="mt-3 text-[15px] leading-relaxed text-[var(--color-muted)]">{p.blurb}</p>
                <ul className="mt-6 grid gap-2.5 border-t border-[var(--color-line)] pt-6 text-[15px]">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2.5"><Check size={18} weight="bold" className="mt-0.5 shrink-0 text-[var(--color-accent)]" />{f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-col gap-5 rounded-2xl bg-[var(--color-panel-2)] p-7 md:flex-row md:items-center md:justify-between">
            <p className="max-w-[80ch] text-[15px] leading-relaxed text-[var(--color-muted)]">
              <span className="font-semibold text-[var(--color-ink)]">Compute at cost. </span>{COMPUTE_NOTE} Early pricing: billing isn&apos;t switched on yet, and these prices may change before it is.
            </p>
            <Link href="/login" className={cn(buttonVariants({ size: "lg", variant: "default" }), "shrink-0")}>Start free</Link>
          </div>
        </section>

        {/* Progress */}
        <section className="border-y border-[var(--color-line)] bg-[var(--color-panel)]">
          <div className={cn(WRAP, "grid gap-5 py-24 lg:grid-cols-[1.3fr_1fr]")}>
            <div>
              <SectionTitle title="What exists today." />
              <p className="mt-4 max-w-[58ch] text-lg leading-relaxed text-[var(--color-muted)]">
                The gateway with streaming and redaction, five grader types, datasets with leakage checks, fine-tune jobs, the eval gate, routing with fallback, a failure inbox, weight export and a savings model. Live and testable.
              </p>
              <div className="mt-8"><DemoButton size="md" variant="default" /></div>
            </div>
            <div className="grid gap-5">
              <div className="rounded-2xl bg-[var(--color-accent-soft)] p-7">
                <GitBranch size={24} className="text-[var(--color-accent)]" />
                <h3 className="mt-3 text-lg font-semibold">Tested and recorded</h3>
                <p className="mt-1 leading-relaxed text-[var(--color-muted)]">Automated tests with CI, workspace isolation enforced in the database, and a real benchmark with raw outputs published.</p>
              </div>
              <div className="rounded-2xl border border-dashed border-[var(--color-line-strong)] p-7">
                <h3 className="text-lg font-semibold">Next: real traffic</h3>
                <p className="mt-1 leading-relaxed text-[var(--color-muted)]">We&apos;re looking for design partners with one high-volume AI workflow to run through the same benchmark.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Founders (only when provided) */}
        {founders.length > 0 && (
          <section className={cn(WRAP, "py-24")}>
            <SectionTitle title="Who is building it." />
            <div className="mt-10 grid gap-8 md:grid-cols-2">
              {founders.map((f) => (
                <div key={f.name}>
                  <div className="text-lg font-semibold">{f.link ? <a href={f.link} target="_blank" rel="noreferrer" className="hover:underline">{f.name}</a> : f.name}</div>
                  <div className="text-sm text-[var(--color-muted)]">{f.role}</div>
                  <p className="mt-3 max-w-[60ch] leading-relaxed">{f.bio}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* FAQ */}
        <section id="faq" className={cn(WRAP, "scroll-mt-20 py-24")}>
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.5fr]">
            <SectionTitle title="Questions, answered." />
            <div className="divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
              {faq.map((x, i) => (
                <details key={x.q} className="group" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                    {x.q}
                    <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-line-strong)] text-[var(--color-muted)] transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-[70ch] pb-6 leading-relaxed text-[var(--color-muted)]">{x.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className={cn(WRAP, "pb-24")}>
          <div className="relative overflow-hidden rounded-3xl px-8 py-14 text-white md:px-14">
            <div aria-hidden className="hero-gradient absolute inset-0" />
            <div aria-hidden className="absolute inset-0 bg-[#0a2540]/55" />
            <div className="relative flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
              <div>
                <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">See the loop run in three minutes.</h2>
                <p className="mt-3 max-w-[52ch] text-lg text-white/85">Seven steps on synthetic support tickets, from first request to a promoted model you own.</p>
              </div>
              <DemoButton />
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--color-line)] bg-[var(--color-panel)]">
        <div className={cn(WRAP, "grid gap-10 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr]")}>
          <div>
            <Logo height={20} />
            <p className="mt-4 max-w-[34ch] text-sm leading-relaxed text-[var(--color-muted)]">Turn your AI traffic into evals, training data and a model you own.</p>
            <div className="mt-5"><ThemeToggle withLabel className="-ml-2.5" /></div>
          </div>
          {[
            { h: "Product", links: [["How it works", "#product"], ["Results", "#results"], ["Pricing", "#pricing"], ["FAQ", "#faq"]] },
            { h: "Developers", links: [["Quickstart", "#developers"], ["Source code", REPO], ["Architecture decisions", `${DOC}/DECISIONS.md`], ["Scaling plan", `${DOC}/SCALE_PLAN.md`]] },
            { h: "Resources", links: [["Benchmark results", `${DOC}/M0_RESULTS.md`], ["Pricing research", `${DOC}/PRICING.md`], ["Sign in", "/login"]] },
          ].map((col) => (
            <div key={col.h}>
              <h3 className="text-sm font-semibold">{col.h}</h3>
              <ul className="mt-4 grid gap-2.5 text-sm text-[var(--color-muted)]">
                {col.links.map(([l, href]) => {
                  const ext = href!.startsWith("http");
                  return (
                    <li key={l}>
                      {ext
                        ? <a href={href} target="_blank" rel="noreferrer" className="transition-colors hover:text-[var(--color-ink)]">{l}</a>
                        : href!.startsWith("#") ? <a href={href} className="transition-colors hover:text-[var(--color-ink)]">{l}</a>
                        : <Link href={href!} className="transition-colors hover:text-[var(--color-ink)]">{l}</Link>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-[var(--color-line)]">
          <div className={cn(WRAP, "flex flex-col gap-2 py-6 text-sm text-[var(--color-muted)] sm:flex-row sm:items-center sm:justify-between")}>
            <span>© 2026 Compintel</span>
            <span>Benchmark numbers come from recorded runs. Demo numbers are labelled simulated.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
