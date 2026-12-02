type Tone = "good" | "neutral" | "critical" | "warning";

const marks: Record<Tone, { icon: string; cls: string }> = {
  good: { icon: "●", cls: "text-good" },
  neutral: { icon: "◔", cls: "text-text-secondary" },
  critical: { icon: "▲", cls: "text-critical" },
  warning: { icon: "◷", cls: "text-warning" },
};

/** Icon, label, and tone together (class diagram 2b); never colour alone. */
export function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  const m = marks[tone];
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className={m.cls} aria-hidden>
        {m.icon}
      </span>
      <span>{label}</span>
    </span>
  );
}
