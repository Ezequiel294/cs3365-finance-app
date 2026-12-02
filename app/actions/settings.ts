"use server";

import type { SettingsChanges } from "@shared/schemas/settings";
import type { UserSettings } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

/** The user's preferences (class diagram 2a SettingsActions). */
export async function getSettings(): Promise<UserSettings> {
  const { client, token } = await api();
  return loaded(await client.get<UserSettings>("/api/settings", token));
}

export async function updateSettings(changes: SettingsChanges): Promise<ActionResult<UserSettings>> {
  const { client, token } = await api();
  const r = await client.put<UserSettings>("/api/settings", changes, token);
  if (!r.ok) return { ok: false, code: r.code, message: r.message, fields: r.fields };
  // Every weekly budget follows the new day at the next read (research R9).
  revalidatePath("/budgets");
  revalidatePath("/settings");
  return { ok: true, data: r.data };
}
