import { z } from "zod";
import { WEEK_STARTS, type Currency, type WeekStart } from "../types";

/**
 * `PUT /api/settings` (003 and 005 contracts/api.md "Settings"): the week start, the currency of
 * combined estimates, or both; at least one, no time zone, nothing else.
 */
export const SettingsChanges = z
  .strictObject({
    weekStart: z.enum(WEEK_STARTS as [string, ...string[]], { error: "Choose a day of the week." }).optional(),
    combinedCurrency: z.enum(["CRC", "USD"], { error: "Choose Colones or Dollars." }).optional(),
  })
  .refine((c) => c.weekStart !== undefined || c.combinedCurrency !== undefined, { error: "Choose a setting to save." });
export type SettingsChanges = { weekStart?: WeekStart; combinedCurrency?: Currency };
