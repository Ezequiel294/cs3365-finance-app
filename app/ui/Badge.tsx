import type { ReactNode } from "react";

type Tone = "neutral" | "positive" | "warning" | "muted";

const tones: Record<Tone, string> = {
  neutral: "bg-page text-text-secondary border-border",
  positive: "bg-page text-positive border-border",
  warning: "bg-page text-text border-warning",
  muted: "bg-page text-text-secondary border-border",
};

/** A small pill for a type or state on a row (class diagram 2b). */
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${tones[tone]}`}>{children}</span>;
}
