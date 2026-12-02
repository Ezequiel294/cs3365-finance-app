import { createHash } from "node:crypto";

/**
 * The tag-set part of a slice key (003 data-model.md SpendingSlice.tagsetKey): the first 16
 * characters of the base64url SHA-256 of the sorted tag ids joined by ",", or "-" for none.
 * It keeps the key short with 20 tags and is the same for the same tags in any order.
 */
export function tagsetKey(tagIds: readonly string[]): string {
  const sorted = [...new Set(tagIds)].sort();
  if (sorted.length === 0) return "-";
  return createHash("sha256").update(sorted.join(",")).digest("base64url").slice(0, 16);
}

/** The sorted, distinct tag ids a slice stores. */
export function sortedTags(tagIds: readonly string[] | undefined): string[] {
  return [...new Set(tagIds ?? [])].sort();
}
