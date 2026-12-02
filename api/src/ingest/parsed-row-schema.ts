import { z } from "zod";

/** Validates a parsed statement row before it is saved (class diagram 5a). */
export const ParsedRowSchema = z.object({
  accountId: z.string().min(1),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  direction: z.enum(["out", "in"]),
  currency: z.enum(["CRC", "USD"]),
  amountMinor: z.number().int().min(1),
  merchantRaw: z.string(),
});
