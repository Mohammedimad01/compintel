/** shadcn/ui-pattern primitives (cva + tailwind-merge). Replaceable by `npx shadcn add ...` (DECISIONS D15). */
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[background-color,color,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[var(--color-ink)] text-[var(--color-bg)] hover:opacity-90",
        accent: "bg-[var(--color-accent)] text-[var(--color-on-accent)] hover:opacity-90",
        outline: "border border-[var(--color-line-strong)] bg-[var(--color-panel)] hover:bg-[var(--color-panel-2)]",
        ghost: "text-[var(--color-muted)] hover:bg-[var(--color-panel-2)] hover:text-[var(--color-ink)]",
        danger: "bg-[var(--color-bad)] text-[var(--color-panel)] hover:opacity-90",
      },
      size: { sm: "h-8 px-3", md: "h-9 px-4", lg: "h-11 px-5 text-base" },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);
export function Button({ className, variant, size, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...p} />;
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-[var(--color-line)] bg-[var(--color-panel)] shadow-soft", className)} {...p} />;
}
export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-line)] px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-[var(--color-muted)]">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
export function CardBody({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4", className)} {...p} />;
}

const badgeVariants = cva("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-[var(--color-panel-2)] text-[var(--color-muted)] border border-[var(--color-line)]",
      accent: "bg-[var(--color-accent-soft)] text-[var(--color-accent)]",
      good: "bg-[var(--color-good-soft)] text-[var(--color-good)]",
      bad: "bg-[var(--color-bad-soft)] text-[var(--color-bad)]",
      warn: "bg-[var(--color-warn-soft)] text-[var(--color-warn)]",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ className, tone, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}
export const SimBadge = () => (
  <Badge tone="warn" title="Produced by the offline simulation provider, not a real model">SIMULATED</Badge>
);

export function Table({ className, ...p }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-sm", className)} {...p} />
    </div>
  );
}
export const Th = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn("border-b border-[var(--color-line)] px-3 py-2.5 text-left text-xs font-medium text-[var(--color-muted)]", className)} {...p} />
);
export const Td = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn("border-b border-[var(--color-line)] px-3 py-2.5 align-top", className)} {...p} />
);

export const inputCls = "h-10 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-panel)] px-3 text-sm text-[var(--color-ink)] outline-none transition-colors placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-soft)]";
export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn(inputCls, p.className)} />;
}
export function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cn(inputCls, "pr-8", p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn(inputCls, "h-auto py-2 font-mono text-xs", p.className)} />;
}
export function Label({ children, hint, htmlFor }: { children: React.ReactNode; hint?: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">
      {children}
      {hint && <span className="ml-1 font-normal">({hint})</span>}
    </label>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-[var(--color-muted)]">{label}</div>
      <div className={cn("num mt-1 text-[26px] font-semibold leading-none tracking-tight", tone === "good" && "text-[var(--color-good)]", tone === "bad" && "text-[var(--color-bad)]")}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-[var(--color-muted)]">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-5 py-12 text-center">
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="mt-1 text-sm text-[var(--color-muted)]">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-[var(--color-muted)]">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-panel-2)] p-3.5 text-xs leading-relaxed">{children}</pre>;
}
