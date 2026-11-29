"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Button, buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils";

/** Advances this org's jobs while any are active (Vercel Hobby cron only runs daily), then refreshes the page. */
export function JobTicker({ active }: { active: number }) {
  const router = useRouter();
  const [state, setState] = useState<{ active: number; last?: string }>({ active });
  const busy = useRef(false);
  useEffect(() => { setState((s) => ({ ...s, active })); }, [active]);
  useEffect(() => {
    if (state.active <= 0) return;
    const id = setInterval(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const r = await fetch("/api/jobs/tick", { method: "POST" });
        const j = (await r.json()) as { active: number; processed: number; report: { kind: string; result: string }[] };
        setState({ active: j.active, last: j.report.at(-1)?.result });
        if (j.processed) router.refresh();
      } finally { busy.current = false; }
    }, 1500);
    return () => clearInterval(id);
  }, [state.active, router]);
  if (state.active <= 0) return null;
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg bg-[var(--color-accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--color-accent)]">
      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[var(--color-accent)]" />
      {state.active} job{state.active === 1 ? "" : "s"} running{state.last ? ` · ${state.last}` : ""}
    </div>
  );
}

export function Submit({ children, variant, size, className, confirm, name, value }: { children: React.ReactNode; variant?: "default" | "accent" | "outline" | "ghost" | "danger"; size?: "sm" | "md" | "lg"; className?: string; confirm?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name={name} value={value} variant={variant} size={size} className={className} disabled={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending ? "Working..." : children}
    </Button>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? "Copied" : label}
    </button>
  );
}
