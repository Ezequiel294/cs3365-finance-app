import { formatMoney } from "@shared/money";
/** Maps a value in [d0, d1] onto [r0, r1] (class diagram 2c `scale`). */
export function linear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0 || 1;
  return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

/**
 * The scale maximum of a BarList (class diagram 2c): the largest value or marker, so the
 * largest bar fills the track and a marker is never outside it. Rows below zero draw no bar.
 */
export function barMaximum(rows: { valueMinor: number; markerMinor?: number }[]): number {
  return rows.reduce((max, r) => Math.max(max, r.valueMinor, r.markerMinor ?? 0), 0);
}

/** A bar's length as a fraction of the track: value ÷ maximum, within 0 and 1. */
export function barFraction(valueMinor: number, maximum: number): number {
  if (maximum <= 0) return 0;
  return Math.max(0, Math.min(valueMinor / maximum, 1));
}

/** One month's group of columns in a ColumnChart (class diagram 2c): x of each column. */
export interface ColumnGroup {
  /** Centre of the group, for its x label. */
  center: number;
  columns: number[];
  columnWidth: number;
}

export const COLUMN_GAP = 2;

/**
 * Where each month's columns go across `width` (class diagram 2c ColumnChart): equal bands, the
 * columns of a band centred with a 2 px gap between them, at most 28 px wide each.
 */
export function columnPositions(months: number, width: number, slots = 2, pad = { l: 8, r: 8 }): ColumnGroup[] {
  const band = (width - pad.l - pad.r) / Math.max(months, 1);
  const columnWidth = Math.max(1, Math.min(28, (band * 0.7 - COLUMN_GAP * (slots - 1)) / slots));
  const groupWidth = columnWidth * slots + COLUMN_GAP * (slots - 1);
  return Array.from({ length: months }, (_, i) => {
    const center = pad.l + band * (i + 0.5);
    const left = center - groupWidth / 2;
    return { center, columnWidth, columns: Array.from({ length: slots }, (_, s) => left + s * (columnWidth + COLUMN_GAP)) };
  });
}

/** Four steps of 1, 2, or 5 × 10ⁿ whole units above zero, the top at or above `maxMinor`. */
export function niceTicks(maxMinor: number): number[] {
  const whole = Math.max(1, Math.ceil(maxMinor / 100));
  const raw = whole / 4;
  const p = Math.max(1, 10 ** Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s * 4 >= whole) ?? 10 * p;
  return [0, 1, 2, 3, 4].map((i) => Math.round(i * step) * 100);
}

/** A tick or baseline label in whole units of the currency ("₡100,000", "$1,000", "$0"). */
export function tickLabel(minor: number, currency: "CRC" | "USD"): string {
  return formatMoney(Math.round(minor / 100) * 100, currency, { dropZeroCents: true });
}

/** A column's height on a plot `plotHeight` tall; 0 (no column) for zero or below. */
export function columnHeight(valueMinor: number, maxMinor: number, plotHeight: number): number {
  if (valueMinor <= 0 || maxMinor <= 0) return 0;
  return (Math.min(valueMinor, maxMinor) / maxMinor) * plotHeight;
}
