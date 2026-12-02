import { z } from "zod";
import { WEEK_STARTS } from "../types";

/** `PUT /api/settings` (003 contracts/api.md "Settings"): the week start only, no time zone. */
export const SettingsChanges = z.strictObject({
  weekStart: z.enum(WEEK_STARTS as [string, ...string[]], { error: "Choose a day of the week." }),
});
export type SettingsChanges = { weekStart: import("../types").WeekStart };
