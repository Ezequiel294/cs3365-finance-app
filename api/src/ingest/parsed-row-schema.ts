import { z } from "zod";
import { isCalendarDate } from "./date-parser";

/** Validates a parsed statement row before it is saved (class diagram 5a). */
export const ParsedRowSchema = z.object({
  accountId: z.string().min(1),
  localDate: z.string().refine(isCalendarDate),
  direction: z.enum(["out", "in"]),
  currency: z.enum(["CRC", "USD"]),
  amountMinor: z.number().int().min(1),
  merchantRaw: z.string(),
});

const FIELD_REASON: Record<string, string> = {
  localDate: "The date could not be read.",
  amountMinor: "The amount could not be read.",
  currency: "The currency could not be read.",
  direction: "A row must have exactly one of a debit or a credit.",
};

/** A row error reason a person can read, instead of the validator's JSON (FR-014). */
export function rowSchemaReason(error: z.ZodError): string {
  const field = String(error.issues[0]?.path[0] ?? "");
  return FIELD_REASON[field] ?? "The row could not be read.";
}
