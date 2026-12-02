"use client";

import Link from "next/link";

export interface ChipOption {
  value: string;
  label: string;
}

/**
 * Several choices as toggle chips with `aria-pressed` (class diagram 2b). An empty option list
 * shows a hint and a link to create one.
 */
export function ChipSelect({ label, options, selected, onChange, max, emptyHint, emptyHref }: { label: string; options: ChipOption[]; selected: string[]; onChange: (next: string[]) => void; max?: number; emptyHint: string; emptyHref: string }) {
  if (options.length === 0) {
    return (
      <p className="text-sm text-text-secondary">
        {emptyHint}{" "}
        <Link href={emptyHref} className="text-accent underline-offset-2 hover:underline">
          Create tags in Settings
        </Link>
      </p>
    );
  }
  const full = max !== undefined && selected.length >= max;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={!on && full}
            onClick={() => onChange(on ? selected.filter((v) => v !== o.value) : [...selected, o.value])}
            className={`min-h-9 rounded-full border px-3 text-sm disabled:opacity-50 ${on ? "border-accent bg-accent text-white" : "border-border bg-surface text-text hover:bg-page"}`}
          >
            {on ? "✓ " : ""}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
