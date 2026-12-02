/**
 * A thin bar for one value against a limit (class diagram 2c): fill to min(value ÷ limit, 1),
 * the critical fill and ▲ at or over the limit, an optional tick (the even pace for today),
 * and the figures always printed beside it, so the bar never carries the number alone.
 */
export function Meter({ valueMinor, limitMinor, markerMinor, figures, label }: { valueMinor: number; limitMinor: number; markerMinor?: number; figures: string; label: string }) {
  const ratio = limitMinor > 0 ? Math.max(0, Math.min(valueMinor / limitMinor, 1)) : 0;
  const atLimit = valueMinor >= limitMinor;
  const over = valueMinor > limitMinor;
  const marker = markerMinor !== undefined && limitMinor > 0 ? Math.max(0, Math.min(markerMinor / limitMinor, 1)) : undefined;
  return (
    <div className="flex flex-col gap-1">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limitMinor}
        aria-valuenow={Math.max(0, Math.min(valueMinor, limitMinor))}
        aria-valuetext={figures}
        className="relative h-2 w-full rounded-full bg-[var(--color-series-1-track)]"
      >
        <div className={`h-2 rounded-full ${atLimit ? "bg-[var(--color-critical)]" : "bg-[var(--color-series-1)]"}`} style={{ width: `${ratio * 100}%` }} />
        {marker !== undefined ? <div aria-hidden="true" className="absolute -top-1 h-4 w-0.5 bg-text" style={{ left: `calc(${marker * 100}% - 1px)` }} /> : null}
      </div>
      <p className={`text-sm font-medium tabular-nums ${over ? "text-negative" : "text-text"}`}>
        {atLimit ? <span aria-hidden="true">▲ </span> : null}
        {figures}
      </p>
    </div>
  );
}
