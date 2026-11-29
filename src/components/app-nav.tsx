"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cube, Exam, GearSix, PiggyBank, PlayCircle, Pulse, SquaresFour, Tray } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Overview", Icon: SquaresFour },
  { href: "/demo", label: "Demo story", Icon: PlayCircle },
  { href: "/traces", label: "Traces", Icon: Pulse },
  { href: "/evals", label: "Evals", Icon: Exam },
  { href: "/models", label: "Models", Icon: Cube },
  { href: "/inbox", label: "Failure inbox", Icon: Tray },
  { href: "/savings", label: "Savings", Icon: PiggyBank },
  { href: "/settings", label: "Settings & keys", Icon: GearSix },
];

/** Sidebar (desktop) / horizontal strip (mobile) navigation with the current page highlighted. */
export function AppNav({ inbox }: { inbox: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible md:pb-0">
      {NAV.map(({ href, label, Icon }) => {
        const active = path === href || path.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm transition-colors",
              active
                ? "bg-[var(--color-accent-soft)] font-medium text-[var(--color-ink)]"
                : "text-[var(--color-muted)] hover:bg-[var(--color-panel-2)] hover:text-[var(--color-ink)]",
            )}
          >
            <Icon size={18} weight={active ? "fill" : "regular"} className={active ? "text-[var(--color-accent)]" : undefined} />
            <span className="flex-1">{label}</span>
            {href === "/inbox" && inbox > 0 && (
              <span className="num rounded-md bg-[var(--color-bad-soft)] px-1.5 text-xs font-medium text-[var(--color-bad)]">{inbox}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
