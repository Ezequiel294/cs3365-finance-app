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
