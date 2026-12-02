import { z } from "zod";

// data-model.md Transaction: accountId, direction, amountMinor, currency, localDate, merchantRaw.

const MESSAGES = {
  account: "Choose an account.",
  amount: "Enter an amount greater than zero.",
  date: "Enter a date.",
  direction: "Choose money out or money in.",
  currency: "Choose CRC or USD.",
  merchant: "Keep the description under 80 characters.",
};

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
});
export type NewTransaction = z.infer<typeof NewTransaction>;
