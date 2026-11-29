import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export const pct = (x: number | null | undefined, d = 1) => (x == null ? "–" : `${(Number(x) * 100).toFixed(d)}%`);
export const usd = (x: number | null | undefined, d = 2) => (x == null ? "–" : `$${Number(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const int = (x: number | null | undefined) => (x == null ? "–" : Number(x).toLocaleString("en-US"));
export const ms = (x: number | null | undefined) => (x == null ? "-" : x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${x} ms`);
export const ago = (d: Date | string) => {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return new Date(d).toLocaleDateString();
};
