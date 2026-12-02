import { z } from "zod";

// data-model.md Transaction: accountId, direction, amountMinor, currency, localDate, merchantRaw.

const MESSAGES = {
  account: "Choose an account.",
  amount: "Enter an amount greater than zero.",
  date: "Enter a date.",
  direction: "Choose money out or money in.",
  currency: "Choose CRC or USD.",
  merchant: "Keep the description under 80 characters.",
  category: "Choose a category from the list.",
  categoryRemoved: "A category can be changed but not removed.",
  tags: "Choose tags from the list.",
  tooManyTags: "A transaction can have up to 20 tags.",
  repeatedTags: "Choose each tag once.",
  kind: "Choose a type from the list.",
  nothing: "Change the category, tags, or type.",
};

const KINDS = ["purchase", "refund", "income", "sinpe_sent", "sinpe_received", "payment_sent", "transfer", "card_payment"] as const;

// data-model.md Transaction.tagIds: the user's tags, no repeats, at most 20 (research R8).
const TagIds = z
  .array(z.string({ error: MESSAGES.tags }).min(1, { error: MESSAGES.tags }), { error: MESSAGES.tags })
  .max(20, { error: MESSAGES.tooManyTags })
  .refine((ids) => new Set(ids).size === ids.length, { error: MESSAGES.repeatedTags });

const CategoryId = z.string({ error: (issue) => (issue.input === null ? MESSAGES.categoryRemoved : MESSAGES.category) }).min(1, { error: MESSAGES.category });

/** A yyyy-mm-dd date that exists (no 30 February). */
function isCalendarDate(iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export const NewTransaction = z.object({
  accountId: z.string({ error: MESSAGES.account }).min(1, { error: MESSAGES.account }),
  direction: z.enum(["out", "in"], { error: MESSAGES.direction }).default("out"),
  amountMinor: z.number({ error: MESSAGES.amount }).int({ error: MESSAGES.amount }).min(1, { error: MESSAGES.amount }),
  currency: z.enum(["CRC", "USD"], { error: MESSAGES.currency }),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: MESSAGES.date }).refine(isCalendarDate, { error: MESSAGES.date }),
  merchantRaw: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : v),
    z.string().max(80, { error: MESSAGES.merchant }).optional(),
  ),
  /** Without it, "Choose automatically": the user's rule files it (FR-008). */
  categoryId: CategoryId.optional(),
  tagIds: TagIds.optional(),
});
export type NewTransaction = z.infer<typeof NewTransaction>;

/**
 * An edit from the transaction dialog or the review list (data-model.md Transaction.categoryId,
 * tagIds, kind). `kind` is checked against the transaction's direction in the service, because
 * the direction is not in the request.
 */
export const TransactionChanges = z
  .object({
    categoryId: CategoryId.optional(),
    tagIds: TagIds.optional(),
    kind: z.enum(KINDS, { error: MESSAGES.kind }).optional(),
  })
  .refine((c) => c.categoryId !== undefined || c.tagIds !== undefined || c.kind !== undefined, { error: MESSAGES.nothing });
export type TransactionChanges = z.infer<typeof TransactionChanges>;
