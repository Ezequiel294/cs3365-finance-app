import { z } from "zod";

// 003 data-model.md Budget: name, currency, limitMinor, period, categoryIds, tagIds, version.
const MESSAGES = {
  name: "Enter a name of 1 to 40 characters.",
  limit: "Enter a limit greater than zero.",
  currency: "Choose colones or dollars.",
  currencyFixed: "A budget's currency can't be changed.",
  period: "Choose a period.",
  categories: "Choose categories from the list.",
  tags: "Choose tags from the list.",
  repeatedCategories: "Choose each category once.",
  repeatedTags: "Choose each tag once.",
  version: "Reload the budget and try again.",
  nothing: "Change the name, limit, period, categories, or tags.",
  dates: "Enter a start date and an end date.",
  datesOnlyCustom: "Dates are only for a custom range.",
  dateOrder: "The end date must be on or after the start date.",
};

export const BUDGET_PERIODS = ["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "CUSTOM"] as const;

/** A yyyy-mm-dd date that exists (no 30 February). */
function isCalendarDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
const DateField = z.string({ error: MESSAGES.dates }).refine(isCalendarDate, { error: MESSAGES.dates });

/** The custom-range rules (data-model.md Budget.startDate, endDate): the message per field. */
export function dateErrors(b: { period?: string; startDate?: string; endDate?: string }): Record<string, string> {
  const out: Record<string, string> = {};
  if (b.period === "CUSTOM") {
    if (!b.startDate) out.startDate = MESSAGES.dates;
    if (!b.endDate) out.endDate = MESSAGES.dates;
  } else if (b.startDate || b.endDate) {
    out[b.startDate ? "startDate" : "endDate"] = MESSAGES.datesOnlyCustom;
  }
  if (b.startDate && b.endDate && b.endDate < b.startDate) out.endDate ??= MESSAGES.dateOrder;
  return out;
}

function checkDates(b: { period?: string; startDate?: string; endDate?: string }, ctx: z.RefinementCtx): void {
  for (const [path, message] of Object.entries(dateErrors(b))) ctx.addIssue({ code: "custom", path: [path], message });
}

export const DATE_MESSAGES = { dates: MESSAGES.dates, datesOnlyCustom: MESSAGES.datesOnlyCustom, dateOrder: MESSAGES.dateOrder };

const Name = z.string({ error: MESSAGES.name }).trim().min(1, { error: MESSAGES.name }).max(40, { error: MESSAGES.name });
const Limit = z.number({ error: MESSAGES.limit }).int({ error: MESSAGES.limit }).min(1, { error: MESSAGES.limit }).max(Number.MAX_SAFE_INTEGER, { error: MESSAGES.limit });
const Period = z.enum(BUDGET_PERIODS, { error: MESSAGES.period });
const ids = (item: string, repeated: string) =>
  z
    .array(z.string({ error: item }).min(1, { error: item }), { error: item })
    .refine((list) => new Set(list).size === list.length, { error: repeated });
const CategoryIds = ids(MESSAGES.categories, MESSAGES.repeatedCategories);
const TagIds = ids(MESSAGES.tags, MESSAGES.repeatedTags);

/** `POST /api/budgets` (contracts/api.md "Budgets"). */
export const NewBudget = z.strictObject({
  name: Name,
  currency: z.enum(["CRC", "USD"], { error: MESSAGES.currency }),
  limitMinor: Limit,
  period: Period,
  startDate: DateField.optional(),
  endDate: DateField.optional(),
  categoryIds: CategoryIds.default([]),
  tagIds: TagIds.default([]),
}).superRefine((b, ctx) => checkDates(b, ctx));
export type NewBudget = z.infer<typeof NewBudget>;

/**
 * `PATCH /api/budgets/{id}`: any of the editable fields and the version read. The currency is
 * fixed at creation (Clarification 1), so a `currency` key gets its own message rather than
 * the unknown-key error.
 */
export const BudgetChanges = z
  .strictObject({
    name: Name.optional(),
    limitMinor: Limit.optional(),
    period: Period.optional(),
    startDate: DateField.optional(),
    endDate: DateField.optional(),
    categoryIds: CategoryIds.optional(),
    tagIds: TagIds.optional(),
    currency: z.never({ error: MESSAGES.currencyFixed }).optional(),
    version: z.number({ error: MESSAGES.version }).int({ error: MESSAGES.version }).min(1, { error: MESSAGES.version }),
  })
  .refine((c) => c.name !== undefined || c.limitMinor !== undefined || c.period !== undefined || c.startDate !== undefined || c.endDate !== undefined || c.categoryIds !== undefined || c.tagIds !== undefined || "currency" in c, { error: MESSAGES.nothing })
  // The other date rules depend on the stored budget, so BudgetService applies them to the result.
  .superRefine((c, ctx) => {
    if (c.startDate && c.endDate && c.endDate < c.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: MESSAGES.dateOrder });
  })
  .transform((c) => {
    const { currency, ...rest } = c;
    void currency;
    return rest;
  });
export type BudgetChanges = z.infer<typeof BudgetChanges>;
