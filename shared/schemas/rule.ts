import { z } from "zod";

// data-model.md Rule: a category and/or a type, and the user's tags (at most 20).
const KINDS = ["purchase", "refund", "income", "sinpe_sent", "sinpe_received", "payment_sent", "transfer", "card_payment"] as const;
const TAGS = "Choose tags from the list.";

export const RuleInput = z
  .object({
    categoryId: z.string({ error: "Choose a category from the list." }).min(1, { error: "Choose a category from the list." }).optional(),
    tagIds: z
      .array(z.string({ error: TAGS }).min(1, { error: TAGS }), { error: TAGS })
      .max(20, { error: "A transaction can have up to 20 tags." })
      .refine((ids) => new Set(ids).size === ids.length, { error: "Choose each tag once." })
      .default([]),
    kind: z.enum(KINDS, { error: "Choose a type from the list." }).optional(),
  })
  .refine((r) => r.categoryId !== undefined || r.kind !== undefined, { error: "A rule needs a category or a type.", path: ["categoryId"] });
export type RuleInput = z.infer<typeof RuleInput>;
