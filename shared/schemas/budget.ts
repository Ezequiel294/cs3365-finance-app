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
};

export const BUDGET_PERIODS = ["MONTHLY"] as const;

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
  categoryIds: CategoryIds.default([]),
  tagIds: TagIds.default([]),
});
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
    categoryIds: CategoryIds.optional(),
    tagIds: TagIds.optional(),
    currency: z.never({ error: MESSAGES.currencyFixed }).optional(),
    version: z.number({ error: MESSAGES.version }).int({ error: MESSAGES.version }).min(1, { error: MESSAGES.version }),
  })
  .refine((c) => c.name !== undefined || c.limitMinor !== undefined || c.period !== undefined || c.categoryIds !== undefined || c.tagIds !== undefined || "currency" in c, { error: MESSAGES.nothing })
  .transform(({ currency: _currency, ...rest }) => rest);
export type BudgetChanges = z.infer<typeof BudgetChanges>;
