/** One part of a SegmentedBar (class diagram §2b). */
export interface Segment {
  key: string;
  label: string;
  value: number;
}

/**
 * The parts a SegmentedBar draws: zero parts dropped, largest first, at most six (the smallest
 * folded into "Other"); drawn only with two parts above zero.
 */
export function segments(parts: Segment[]): { parts: Segment[]; drawn: boolean } {
  const kept = parts.filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const out = kept.length > 6 ? [...kept.slice(0, 5), { key: "other", label: "Other", value: kept.slice(5).reduce((s, p) => s + p.value, 0) }] : kept;
  return { parts: out, drawn: out.length >= 2 };
}
