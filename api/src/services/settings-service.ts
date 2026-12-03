import type { SettingsChanges } from "@shared/schemas/settings";
import type { Currency, SettingsView, UserSettings } from "@shared/types";
import type { CurrencyCountStore } from "../repositories/aggregate-repository";
import type { SettingsStore } from "../repositories/reference-repository";

const DEFAULTS: UserSettings = { weekStart: "MONDAY", combinedCurrency: "CRC" };
const CURRENCIES: Currency[] = ["CRC", "USD"];

export interface SettingsServiceDeps {
  settings: SettingsStore;
  accounts: { listAccounts(userId: string): Promise<{ currency: Currency }[]> };
  counts: CurrencyCountStore;
}

/**
 * The user's preferences (003 research R9; 005 research R6). Weekly periods are computed from
 * `weekStart` at each read of the Budgets page, so saving it rebuilds nothing. The view adds
 * `currencies`: the user's account currencies and every currency with a transaction (005
 * research R7), so Settings shows "Combined figures in" only to a user with both.
 */
export class SettingsService {
  constructor(private readonly deps: SettingsServiceDeps) {}

  private async stored(userId: string): Promise<UserSettings> {
    return { ...DEFAULTS, ...((await this.deps.settings.getSettings(userId)) ?? {}) };
  }

  private async view(userId: string, settings: UserSettings): Promise<SettingsView> {
    const [accounts, counts] = await Promise.all([this.deps.accounts.listAccounts(userId), this.deps.counts.getCurrencyCounts(userId)]);
    const held = new Set<Currency>([...accounts.map((a) => a.currency), ...counts.filter((c) => c.count > 0).map((c) => c.currency)]);
    return { ...settings, currencies: CURRENCIES.filter((c) => held.has(c)) };
  }

  async get(userId: string): Promise<SettingsView> {
    return this.view(userId, await this.stored(userId));
  }

  /** Merges the fields sent into the stored settings (005 research R6). */
  async update(userId: string, changes: SettingsChanges): Promise<SettingsView> {
    const settings: UserSettings = { ...(await this.stored(userId)), ...changes };
    await this.deps.settings.putSettings(userId, settings);
    return this.view(userId, settings);
  }
}
