import { cn } from "@/lib/utils";

/**
 * Brand marks from the founder-supplied artwork, stored as alpha masks in public/brand/ and filled with the
 * current text colour, so the same asset works in light and dark themes (shading of the fold is preserved).
 */
const LOGO_RATIO = 1160 / 197;
const MARK_RATIO = 162 / 170;

export function Logo({ className, height = 22 }: { className?: string; height?: number }) {
  return (
    <span
      role="img"
      aria-label="Compintel"
      className={cn("brand-mask inline-block shrink-0 text-[var(--color-ink)]", className)}
      style={{ height, width: Math.round(height * LOGO_RATIO), maskImage: "url(/brand/logo-mask.png)", WebkitMaskImage: "url(/brand/logo-mask.png)" }}
    />
  );
}

export function Mark({ className, size = 24 }: { className?: string; size?: number }) {
  return (
    <span
      aria-hidden
      className={cn("brand-mask inline-block shrink-0 text-[var(--color-ink)]", className)}
      style={{ height: size, width: Math.round(size * MARK_RATIO), maskImage: "url(/brand/mark-mask.png)", WebkitMaskImage: "url(/brand/mark-mask.png)" }}
    />
  );
}

/** Logo with an optional one-line descriptor underneath (used in the app sidebar). */
export function Wordmark({ className, sub, height = 22 }: { className?: string; sub?: boolean; height?: number }) {
  return (
    <span className={cn("inline-flex flex-col gap-1.5", className)}>
      <Logo height={height} />
      {sub && <span className="text-xs text-[var(--color-muted)]">Own your intelligence</span>}
    </span>
  );
}
