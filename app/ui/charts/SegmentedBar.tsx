import { segments, type Segment } from "@/app/lib/segments";

export interface SegmentedPart extends Segment {
  /** The figures printed in the legend, so no part is shown by its colour alone. */
  figures: string;
}

/**
 * One whole split into parts (class diagram §2b SegmentedBar): a tall, thin bar drawn as server
 * SVG, with its legend. At most six parts; zero parts dropped; drawn only with two parts above
 * zero, otherwise only the legend.
 */
export function SegmentedBar({ parts, ariaLabel }: { parts: SegmentedPart[]; ariaLabel: string }) {
  const { parts: kept, drawn } = segments(parts);
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const total = kept.reduce((s, p) => s + p.value, 0);
  let x = 0;
  return (
    <div>
      {drawn ? (
        <svg className="mb-3 block h-6 w-full" role="img" aria-label={ariaLabel} preserveAspectRatio="none" viewBox="0 0 100 24">
          <title>{ariaLabel}</title>
          {kept.map((p, i) => {
            const width = (p.value / total) * 100;
            const rect = <rect key={p.key} x={x} y={0} width={Math.max(width - 0.4, 0.2)} height={24} fill={`var(--color-series-${(i % 6) + 1})`} />;
            x += width;
            return rect;
          })}
        </svg>
      ) : null}
      <ul className="text-sm">
        {kept.map((p, i) => (
          <li key={p.key} className="flex items-center justify-between gap-3 py-1">
            <span className="flex min-w-0 items-center gap-2">
              {drawn ? <span aria-hidden className="inline-block h-3 w-3 shrink-0 rounded-[2px]" style={{ background: `var(--color-series-${(i % 6) + 1})` }} /> : null}
              <span className="truncate">{p.label}</span>
            </span>
            <span className="text-right tabular-nums whitespace-nowrap">{byKey.get(p.key)?.figures ?? ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
