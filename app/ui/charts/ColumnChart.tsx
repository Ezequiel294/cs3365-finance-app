import type { Currency } from "@shared/types";
import { formatMoney } from "@shared/money";
import { columnHeight, columnPositions, niceTicks, tickLabel } from "./scale";

/** One series of a ColumnChart (class diagram 2c ColumnSeries); `seriesSlot` is its colour and position. */
export interface ColumnSeries {
  label: string;
  seriesSlot: 1 | 2;
  valuesMinor: number[];
}

const W = 400;
const H = 220;
const PAD = { l: 56, r: 8, t: 16, b: 34 };
const SHORT = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const LONG = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Server-rendered SVG columns (class diagram 2c): one group per month with the series in fixed
 * slots and a 2 px gap, a y axis from 0 with four nice ticks in whole units of the currency,
 * short month labels with the year under the first month and every January, a zero printed on
 * the baseline instead of a gap, a value label on the latest month, a <title> per column, and a
 * legend of swatch and label, so no series is told by colour alone.
 */
export function ColumnChart({ months, series, currency, ariaLabel }: { months: string[]; series: ColumnSeries[]; currency: Currency; ariaLabel: string }) {
  const ticks = niceTicks(Math.max(0, ...series.flatMap((s) => s.valuesMinor)));
  const top = ticks[ticks.length - 1];
  const plotH = H - PAD.t - PAD.b;
  const y = (v: number) => PAD.t + plotH - columnHeight(v, top, plotH);
  const groups = columnPositions(months.length, W - PAD.l, series.length, { l: 4, r: PAD.r }).map((g) => ({ ...g, center: g.center + PAD.l, columns: g.columns.map((x) => x + PAD.l) }));
  const baseline = PAD.t + plotH;
  const last = months.length - 1;
  return (
    <figure className="m-0">
      <ul className="mb-2 flex flex-wrap gap-4 text-sm" aria-label="Legend">
        {series.map((s) => (
          <li key={s.label} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: `var(--color-series-${s.seriesSlot})` }} />
            {s.label}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-axis)" strokeWidth={t === 0 ? 1 : 0.5} />
            <text x={PAD.l - 4} y={(t === 0 ? baseline : y(t)) + 4} fontSize={11} textAnchor="end" fill="var(--color-text-secondary)">
              {tickLabel(t, currency)}
            </text>
          </g>
        ))}
        {groups.map((g, i) => (
          <g key={months[i]}>
            {series.map((s, k) => {
              const v = s.valuesMinor[i] ?? 0;
              const h = columnHeight(v, top, plotH);
              const x = g.columns[k];
              const title = `${s.label}, ${LONG(months[i])}: ${formatMoney(v, currency)}`;
              return (
                <g key={s.label}>
                  {h > 0 ? (
                    <rect x={x} y={baseline - h} width={g.columnWidth} height={h} fill={`var(--color-series-${s.seriesSlot})`}>
                      <title>{title}</title>
                    </rect>
                  ) : (
                    <text x={x + g.columnWidth / 2} y={baseline - 3} fontSize={9} textAnchor="middle" fill="var(--color-text-secondary)">
                      <title>{title}</title>
                      {tickLabel(0, currency)}
                    </text>
                  )}
                  {i === last && h > 0 ? (
                    <text x={x + g.columnWidth / 2} y={baseline - h - 3} fontSize={9} textAnchor="middle" fill="var(--color-text)">
                      {tickLabel(v, currency)}
                    </text>
                  ) : null}
                </g>
              );
            })}
            <text x={g.center} y={baseline + 14} fontSize={11} textAnchor="middle" fill="var(--color-text-secondary)">
              {SHORT(months[i])}
            </text>
            {i === 0 || months[i].endsWith("-01") ? (
              <text x={g.center} y={baseline + 27} fontSize={10} textAnchor="middle" fill="var(--color-text-secondary)">
                {months[i].slice(0, 4)}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </figure>
  );
}
