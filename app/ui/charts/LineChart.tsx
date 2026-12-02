import { linear } from "./scale";

export interface LineSeries {
  label: string;
  values: number[];
  /** "main" is the series the chart is about; "context" is drawn quieter (the even pace). */
  role: "main" | "context";
}

/**
 * Server-rendered SVG line chart (class diagram 2c): days on the x axis labelled at the start,
 * today, and the end; the main series ends in a dot with its label; a limit line across the
 * plot. Every label is text, so nothing is told by colour alone.
 */
export function LineChart({ xLabels, series, limit, format, ariaLabel }: { xLabels: string[]; series: LineSeries[]; limit?: { value: number; label: string }; format: (v: number) => string; ariaLabel: string }) {
  const W = 640;
  const H = 220;
  const pad = { l: 8, r: 120, t: 20, b: 28 };
  const n = Math.max(xLabels.length, 2);
  const max = Math.max(1, limit?.value ?? 0, ...series.flatMap((s) => s.values));
  const min = Math.min(0, ...series.flatMap((s) => s.values));
  const x = linear(0, n - 1, pad.l, W - pad.r);
  const y = linear(min, max, H - pad.b, pad.t);
  const path = (values: number[]) => values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const main = series.find((s) => s.role === "main");
  const lastIndex = main ? main.values.length - 1 : -1;
  const ticks = [...new Set([0, lastIndex, xLabels.length - 1].filter((i) => i >= 0))];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
      <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--color-axis)" strokeWidth={1} />
      {limit ? (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={y(limit.value)} y2={y(limit.value)} stroke="var(--color-text-secondary)" strokeWidth={1} strokeDasharray="4 3" />
          <text x={W - pad.r + 6} y={y(limit.value) + 4} fontSize={12} fill="var(--color-text-secondary)">
            {limit.label}
          </text>
        </g>
      ) : null}
      {series.map((s) =>
        s.values.length ? (
          <g key={s.label}>
            <path d={path(s.values)} fill="none" stroke={s.role === "main" ? "var(--color-series-1)" : "var(--color-axis)"} strokeWidth={2} strokeDasharray={s.role === "context" ? "6 4" : undefined} />
            <text x={x(s.values.length - 1) + 8} y={y(s.values[s.values.length - 1]) + (s.role === "main" ? -6 : 14)} fontSize={12} fill={s.role === "main" ? "var(--color-text)" : "var(--color-text-secondary)"}>
              {s.label}
            </text>
          </g>
        ) : null,
      )}
      {main && lastIndex >= 0 ? <circle cx={x(lastIndex)} cy={y(main.values[lastIndex])} r={4} fill="var(--color-series-1)" stroke="var(--color-surface)" strokeWidth={2} /> : null}
      {ticks.map((i) => (
        <text key={i} x={x(i)} y={H - 8} fontSize={12} fill="var(--color-text-secondary)" textAnchor={i === 0 ? "start" : i === xLabels.length - 1 ? "end" : "middle"}>
          {xLabels[i]}
        </text>
      ))}
      <desc>{`Scale from ${format(min)} to ${format(max)}`}</desc>
    </svg>
  );
}
