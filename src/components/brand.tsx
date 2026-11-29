import { cn } from "@/lib/utils";

/** The Compintel mark: a closed loop around an owned core. Same geometry as app/icon.svg. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("h-7 w-7 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--color-accent)" />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--color-on-accent)" strokeWidth="3" />
      <circle cx="16" cy="16" r="3" fill="var(--color-on-accent)" />
    </svg>
  );
}

export function Wordmark({ className, sub }: { className?: string; sub?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Mark />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight">Compintel</span>
        {sub && <span className="block text-xs text-[var(--color-muted)]">Own your intelligence</span>}
      </span>
    </span>
  );
}
