import { z } from "zod";

// data-model.md Category.name, Tag.name: 1–40 characters after trimming.
const NAME = "Enter a name of 1 to 40 characters.";

export const NewCatalogEntry = z.object({
  name: z.string({ error: NAME }).trim().min(1, { error: NAME }).max(40, { error: NAME }),
});
export type NewCatalogEntry = z.infer<typeof NewCatalogEntry>;
