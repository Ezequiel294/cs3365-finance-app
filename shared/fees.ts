import { roundHalfEven } from "./money";
import type { Fee } from "./types";

/**
 * The design's FeeCalculator as pure functions (007 research R5), imported by the form and by
 * the API so the suggestion and the stored fee always agree (FR-029). Integers only.
 */

/** `flatCents + roundHalfEven(baseCents × percentBps ÷ 10000)`, rounded once (FR-024). */
export function fee(f: Fee, baseCents: number): number {
  return f.flatCents + Number(roundHalfEven(BigInt(baseCents) * BigInt(f.percentBps), BigInt(10_000)));
}
