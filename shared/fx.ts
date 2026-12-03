import type { Currency } from "./types";

/** A rate as an exact fraction: `numerator / scale` colones per dollar (005 research R4). */
export interface Fraction {
  numerator: bigint;
  scale: bigint;
}

/**
 * The BCCR's published decimal text ("510.95") as an exact fraction, every decimal kept.
 * Anything that is not a plain positive decimal is refused.
 */
export function parseRate(rateText: string): Fraction {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rateText);
  if (!m) throw new Error("Not a rate");
  const decimals = m[2] ?? "";
  const numerator = BigInt(m[1] + decimals);
  if (numerator <= BigInt(0)) throw new Error("Not a positive rate");
  return { numerator, scale: BigInt(10) ** BigInt(decimals.length) };
}

/** `n / d` rounded half to even, for d > 0. */
function roundHalfEven(n: bigint, d: bigint): bigint {
  let q = n / d;
  let r = n % d;
  if (r < BigInt(0)) {
    q -= BigInt(1);
    r += d;
  }
  const twice = BigInt(2) * r;
  if (twice > d || (twice === d && q % BigInt(2) !== BigInt(0))) q += BigInt(1);
  return q;
}

/**
 * One combined figure (005 research R4, FR-009): `ownMinor` is already in `target`'s minor
 * units, `otherMinor` in the other currency's. The other part is converted at the rate, added,
 * and the sum is rounded once, half to even, to the cent for dollars and to a whole colón for
 * colones. Exact integer arithmetic throughout; the result is an integer number of minor units.
 */
export function combine(ownMinor: number, otherMinor: number, rateText: string, target: Currency): number {
  const { numerator, scale } = parseRate(rateText);
  const own = BigInt(ownMinor);
  const other = BigInt(otherMinor);
  if (target === "CRC") {
    // céntimos = own + other cents × rate; rounded to a multiple of 100.
    return Number(roundHalfEven(own * scale + other * numerator, scale * BigInt(100)) * BigInt(100));
  }
  // cents = own + other céntimos / rate.
  return Number(roundHalfEven(own * numerator + other * scale, numerator));
}
