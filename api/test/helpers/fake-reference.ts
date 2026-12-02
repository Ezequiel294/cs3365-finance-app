import type { Account, Budget, Category, Rule, Tag, UserSettings } from '@shared/types';
import { ConflictError } from '../../src/errors';
import type { ReferenceStore } from '../../src/repositories/reference-repository';

/** In-memory stand-in for ReferenceRepository, with the same version rule. */
export class FakeReference implements ReferenceStore {
  readonly accounts = new Map<string, Map<string, Account>>();
  /** Catalog items by partition: 'GLOBAL' or a user id. */
  readonly categories = new Map<string, Map<string, Category>>();
  readonly tags = new Map<string, Map<string, Tag>>();
  readonly rules = new Map<string, Map<string, Rule>>();
  /** Budgets by user (003 data-model.md Budget). */
  readonly budgets = new Map<string, Map<string, Budget>>();
  /** Every budget write, to check that only BUDGET# items change (003 FR-025). */
  readonly budgetWrites: string[] = [];

  /** As ReferenceRepository: nameKey is stored but never returned. */
  private budgetOut(b: Budget): Budget {
    const { nameKey: _nameKey, ...rest } = structuredClone(b) as Budget & { nameKey?: string };
    return rest;
  }

  async listBudgets(userId: string) {
    return [...this.part(this.budgets, userId).values()].map((b) => this.budgetOut(b));
  }

  async getBudget(userId: string, id: string) {
    const b = this.part(this.budgets, userId).get(id);
    return b ? this.budgetOut(b) : undefined;
  }

  /** The stored item, nameKey included. */
  storedBudget(userId: string, id: string) {
    return this.part(this.budgets, userId).get(id) as (Budget & { nameKey?: string }) | undefined;
  }

  async putBudget(userId: string, budget: Budget) {
    if (this.part(this.budgets, userId).has(budget.id)) throw new ConflictError();
    this.budgetWrites.push(`put ${budget.id}`);
    this.part(this.budgets, userId).set(budget.id, { ...structuredClone(budget), nameKey: budget.name.trim().toLocaleLowerCase('es') } as Budget);
  }

  async updateBudget(userId: string, budget: Budget, expectedVersion: number) {
    const current = this.part(this.budgets, userId).get(budget.id);
    if (!current || current.version !== expectedVersion) throw new ConflictError();
    this.budgetWrites.push(`update ${budget.id}`);
    this.part(this.budgets, userId).set(budget.id, { ...structuredClone(budget), nameKey: budget.name.trim().toLocaleLowerCase('es') } as Budget);
  }

  async deleteBudget(userId: string, id: string, expectedVersion: number) {
    const current = this.part(this.budgets, userId).get(id);
    if (!current || current.version !== expectedVersion) throw new ConflictError();
    this.budgetWrites.push(`delete ${id}`);
    this.part(this.budgets, userId).delete(id);
  }

  seedBudgets(userId: string, ...budgets: Budget[]) {
    for (const b of budgets) this.part(this.budgets, userId).set(b.id, structuredClone(b));
  }

  /** PROFILE items by user (003 research R9). */
  readonly settings = new Map<string, UserSettings>();
  readonly profileWrites: { userId: string; settings: UserSettings }[] = [];

  async getSettings(userId: string) {
    const s = this.settings.get(userId);
    return s ? structuredClone(s) : undefined;
  }

  async putSettings(userId: string, settings: UserSettings) {
    this.profileWrites.push({ userId, settings: structuredClone(settings) });
    this.settings.set(userId, structuredClone(settings));
  }

  /** How many times listRules ran (one query per import, research R3). */
  listRulesCalls = 0;

  async getRule(userId: string, merchantKey: string) {
    const r = this.part(this.rules, userId).get(merchantKey);
    return r ? structuredClone(r) : undefined;
  }

  async listRules(userId: string) {
    this.listRulesCalls += 1;
    return [...this.part(this.rules, userId).values()].map((r) => structuredClone(r));
  }

  async putRule(userId: string, rule: Rule) {
    this.part(this.rules, userId).set(rule.merchantKey, structuredClone(rule));
  }

  private part<T>(map: Map<string, Map<string, T>>, key: string): Map<string, T> {
    let m = map.get(key);
    if (!m) map.set(key, (m = new Map()));
    return m;
  }

  seedGlobal(...categories: Category[]) {
    for (const c of categories) this.part(this.categories, 'GLOBAL').set(c.id, structuredClone(c));
  }

  seedCategories(userId: string, ...categories: Category[]) {
    for (const c of categories) this.part(this.categories, userId).set(c.id, structuredClone(c));
  }

  seedTags(userId: string, ...tags: Tag[]) {
    for (const t of tags) this.part(this.tags, userId).set(t.id, structuredClone(t));
  }

  async listCategories(userId: string) {
    return [...this.part(this.categories, 'GLOBAL').values(), ...this.part(this.categories, userId).values()].map((c) => structuredClone(c));
  }

  async listTags(userId: string) {
    return [...this.part(this.tags, userId).values()].map((t) => structuredClone(t));
  }

  async getCategories(userId: string, ids: string[]) {
    return ids.flatMap((id) => {
      const c = this.part(this.categories, 'GLOBAL').get(id) ?? this.part(this.categories, userId).get(id);
      return c ? [structuredClone(c)] : [];
    });
  }

  async getTags(userId: string, ids: string[]) {
    return ids.flatMap((id) => {
      const t = this.part(this.tags, userId).get(id);
      return t ? [structuredClone(t)] : [];
    });
  }

  async putCategory(userId: string, category: Category) {
    this.seedCategories(userId, category);
  }

  async putTag(userId: string, tag: Tag) {
    this.seedTags(userId, tag);
  }

  seed(userId: string, ...accounts: Account[]) {
    const byId = this.accounts.get(userId) ?? new Map<string, Account>();
    for (const a of accounts) byId.set(a.id, structuredClone(a));
    this.accounts.set(userId, byId);
  }

  async getAccount(userId: string, id: string) {
    const a = this.accounts.get(userId)?.get(id);
    return a ? structuredClone(a) : undefined;
  }

  async listAccounts(userId: string) {
    return [...(this.accounts.get(userId)?.values() ?? [])].map((a) => structuredClone(a));
  }

  async findAccountByCard(userId: string, last4: string) {
    return (await this.listAccounts(userId)).find((a) => a.cardLast4s.includes(last4));
  }

  async putAccount(userId: string, account: Account) {
    if (this.accounts.get(userId)?.has(account.id)) throw new ConflictError();
    this.seed(userId, account);
  }

  async updateAccount(userId: string, account: Account, expectedVersion: number) {
    const current = this.accounts.get(userId)?.get(account.id);
    if (!current || current.version !== expectedVersion) throw new ConflictError();
    this.seed(userId, account);
  }

  accountCountItem(userId: string, accountId: string, delta: number) {
    return { kind: "count" as const, userId, accountId, delta };
  }

  /** Applies "count" items from a fake transactWrite; ignores the rest. */
  apply(items: unknown[]) {
    for (const item of items as Array<{ kind?: string; userId: string; accountId: string; delta: number }>) {
      if (item?.kind !== "count") continue;
      const current = this.accounts.get(item.userId)?.get(item.accountId);
      if (current) current.transactionCount += item.delta;
    }
  }
}

export function account(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    name: 'BAC colones',
    bank: 'BAC',
    currency: 'CRC',
    iban: 'CR00010200000123456781',
    cardLast4s: ['1111'],
    transactionCount: 0,
    version: 1,
    ...overrides,
  };
}

/** The sixteen built-in categories of class diagram §6, as the seed writes them. */
export function globalCategories(): Category[] {
  const list: [string, string][] = [
    ['groceries', 'Groceries'], ['eating-out', 'Eating out'], ['transport', 'Transport'], ['fuel', 'Fuel'],
    ['utilities', 'Utilities'], ['phone-internet', 'Phone and internet'], ['subscriptions', 'Subscriptions'], ['clothing', 'Clothing'],
    ['education', 'Education'], ['entertainment', 'Entertainment'], ['travel', 'Travel'], ['health', 'Health'],
    ['gifts-donations', 'Gifts and donations'], ['bank-fees', 'Bank fees'], ['income-interest', 'Income and interest'], ['other', 'Other'],
  ];
  return list.map(([id, name]) => ({ id, name, scope: 'global' }));
}

/** A monthly budget in colones with no filters, version 1 (003 data-model.md Budget). */
export function budget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 'b-1',
    name: 'Everything',
    currency: 'CRC',
    limitMinor: 10000000,
    period: 'MONTHLY',
    categoryIds: [],
    tagIds: [],
    createdAt: '2026-12-01T18:00:00.000Z',
    version: 1,
    ...overrides,
  } as Budget;
}
