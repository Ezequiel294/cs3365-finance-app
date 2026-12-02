import type { SettingsChanges } from "@shared/schemas/settings";
import type { UserSettings } from "@shared/types";
import type { SettingsStore } from "../repositories/reference-repository";

const DEFAULTS: UserSettings = { weekStart: "MONDAY" };

/**
 * The user's preferences (003 research R9). Weekly periods are computed from `weekStart` at
 * each read of the Budgets page, so saving it rebuilds nothing.
 */
export class SettingsService {
  constructor(private readonly store: SettingsStore) {}

  async get(userId: string): Promise<UserSettings> {
    return (await this.store.getSettings(userId)) ?? { ...DEFAULTS };
  }

  async update(userId: string, changes: SettingsChanges): Promise<UserSettings> {
    const settings: UserSettings = { weekStart: changes.weekStart };
    await this.store.putSettings(userId, settings);
    return settings;
  }
}
