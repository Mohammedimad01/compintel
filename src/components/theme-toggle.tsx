"use client";
import { useEffect, useState } from "react";
import { Desktop, Moon, Sun } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

type Choice = "system" | "light" | "dark";
const ORDER: Choice[] = ["system", "light", "dark"];
const LABEL: Record<Choice, string> = { system: "Theme: system", light: "Theme: light", dark: "Theme: dark" };

function apply(c: Choice) {
  const el = document.documentElement;
  if (c === "system") delete el.dataset.theme; else el.dataset.theme = c;
  try { if (c === "system") localStorage.removeItem("theme"); else localStorage.setItem("theme", c); } catch { /* private mode */ }
}

/** Cycles system → light → dark. The choice is applied before paint by the script in layout.tsx. */
export function ThemeToggle({ className, withLabel }: { className?: string; withLabel?: boolean }) {
  const [choice, setChoice] = useState<Choice>("system");
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("theme"); } catch { /* ignore */ }
    if (saved === "light" || saved === "dark") setChoice(saved);
  }, []);
  const next = ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length]!;
  const Icon = choice === "light" ? Sun : choice === "dark" ? Moon : Desktop;
  return (
    <button
      type="button"
      onClick={() => { apply(next); setChoice(next); }}
      aria-label={`${LABEL[choice]}. Switch to ${next}.`}
      title={`${LABEL[choice]} (click for ${next})`}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-[var(--color-muted)] transition-colors hover:bg-[var(--color-panel-2)] hover:text-[var(--color-ink)] active:scale-[0.98]",
        className,
      )}
    >
      <Icon size={18} weight="regular" />
      {withLabel && <span className="capitalize">{choice}</span>}
    </button>
  );
}
