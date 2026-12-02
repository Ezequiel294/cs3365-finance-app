/**
 * What counts as the same merchant (research R4, FR-019): lower case, every character that is
 * not a letter, digit, or white space turned into a space, every run of 1 to 5 digits (a store
 * number) removed, white space collapsed. A run of 6 or more digits (an account or phone
 * number) is kept. An empty result means the transaction has no merchant.
 */
export const Normalizer = {
  normalize(text: string | undefined): string | undefined {
    if (!text) return undefined;
    const key = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\p{N}+/gu, (run) => (run.length <= 5 ? "" : run))
      .replace(/\s+/g, " ")
      .trim();
    return key || undefined;
  },
};
