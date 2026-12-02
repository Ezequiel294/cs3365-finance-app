import { z } from "zod";

const MIB = 1024 * 1024;

/** data-model.md ImportJob: the start of a statement import (contracts/api.md). */
export const NewImport = z.object({
  accountId: z.string().min(1, { error: "Choose an account." }),
  fileName: z.string().min(1, { error: "Choose a file." }),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i, { error: "The file could not be read." }),
  size: z.number().int().min(1, { error: "The file is empty." }).max(MIB, { error: "The file is larger than 1 MB." }),
});
export type NewImport = z.infer<typeof NewImport>;
