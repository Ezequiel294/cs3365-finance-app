import type { Account, Category, Rule, Tag } from '@shared/types';
import { ConflictError } from '../../src/errors';
import type { ReferenceStore } from '../../src/repositories/reference-repository';

/** In-memory stand-in for ReferenceRepository, with the same version rule. */
export class FakeReference implements ReferenceStore {
  readonly accounts = new Map<string, Map<string, Account>>();
  /** Catalog items by partition: 'GLOBAL' or a user id. */
  readonly categories = new Map<string, Map<string, Category>>();
  readonly tags = new Map<string, Map<string, Tag>>();
  readonly rules = new Map<string, Map<string, Rule>>();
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
