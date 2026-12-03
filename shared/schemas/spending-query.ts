import { z } from "zod";

// 004 contracts/api.md "Spending": the query of GET /api/analytics/spending.
const MESSAGES = {
  from: "Enter the first month as yyyy-mm.",
  to: "Enter the last month as yyyy-mm.",
  order: "The last month must be on or after the first.",
  span: "Choose at most 12 months.",
  month: "Choose a month as yyyy-mm.",
  currency: "Choose colones or dollars.",
  groupBy: "Group by category or tag.",
};

export const GROUP_BY = ["category", "tag"] as const;

export const MAX_RANGE_MONTHS = 12;

/** A yyyy-mm month that exists (01 to 12). */
export function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Months from `from` to `to`, both included (1 for the same month). */
export function monthSpan(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

const Month = (error: string) => z.string({ error }).refine(isMonth, { error });

/** The range shape: twelve months at most, both currencies returned (research R5). */
export const SpendingRange = z
  .strictObject({ from: Month(MESSAGES.from), to: Month(MESSAGES.to) })
  .superRefine((q, ctx) => {
    if (q.from > q.to) ctx.addIssue({ code: "custom", path: ["to"], message: MESSAGES.order });
    else if (monthSpan(q.from, q.to) > MAX_RANGE_MONTHS) ctx.addIssue({ code: "custom", path: ["from"], message: MESSAGES.span });
  });
export type SpendingRange = z.infer<typeof SpendingRange>;

/** The month shape: one month's breakdown in one currency (research R4, R6). */
export const SpendingMonth = z.strictObject({
  month: Month(MESSAGES.month),
  currency: z.enum(["CRC", "USD"], { error: MESSAGES.currency }),
  groupBy: z.enum(GROUP_BY, { error: MESSAGES.groupBy }),
});
export type SpendingMonth = z.infer<typeof SpendingMonth>;

/**
 * Either shape, chosen by its parameters: `from`/`to` for the range, otherwise the month shape.
 * Each keeps its own field messages; parameters of the other shape are refused.
 */
export const SpendingQuery = z.custom<Record<string, unknown>>((v) => typeof v === "object" && v !== null).transform((q, ctx): SpendingRange | SpendingMonth => {
  const r = ("from" in q || "to" in q ? SpendingRange : SpendingMonth).safeParse(q);
  if (!r.success) {
    for (const issue of r.error.issues) ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
    return z.NEVER;
  }
  return r.data;
});
export type SpendingQuery = z.infer<typeof SpendingQuery>;

export function isRangeQuery(q: SpendingQuery): q is SpendingRange {
  return "from" in q;
}
