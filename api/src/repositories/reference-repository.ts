import type { Account, Broker, Budget, Category, Rule, Tag, UserSettings } from '@shared/types';
import { ConflictError } from '../errors';
import { isConditionFailure, strip, type DynamoStore, type TransactItem } from './dynamo-store';
import { Keys } from './keys';

/** What services need from the `Reference` table. */
export interface ReferenceStore {
  getAccount(userId: string, id: string): Promise<Account | undefined>;
  listAccounts(userId: string): Promise<Account[]>;
  findAccountByCard(userId: string, last4: string): Promise<Account | undefined>;
  putAccount(userId: string, account: Account): Promise<void>;
  updateAccount(userId: string, account: Account, expectedVersion: number): Promise<void>;
}

/** What the catalog and the services that validate ids need (research R5, R9). */
export interface CatalogStore {
  listCategories(userId: string): Promise<Category[]>;
  listTags(userId: string): Promise<Tag[]>;
  getCategories(userId: string, ids: string[]): Promise<Category[]>;
  getTags(userId: string, ids: string[]): Promise<Tag[]>;
  putCategory(userId: string, category: Category): Promise<void>;
  putTag(userId: string, tag: Tag): Promise<void>;
}

/** The user's merchant rules (research R3, R6). */
export interface RuleStore {
  getRule(userId: string, merchantKey: string): Promise<Rule | undefined>;
  listRules(userId: string): Promise<Rule[]>;
  putRule(userId: string, rule: Rule): Promise<void>;
}

/** The user's budgets (003 data-model.md Budget); `nameKey` is stored but never returned. */
export interface BudgetStore {
  listBudgets(userId: string): Promise<Budget[]>;
  getBudget(userId: string, id: string): Promise<Budget | undefined>;
  putBudget(userId: string, budget: Budget): Promise<void>;
  updateBudget(userId: string, budget: Budget, expectedVersion: number): Promise<void>;
  deleteBudget(userId: string, id: string, expectedVersion: number): Promise<void>;
}

/** The PROFILE item (003 research R9). */
export interface SettingsStore {
  getSettings(userId: string): Promise<Partial<UserSettings> | undefined>;
  putSettings(userId: string, settings: UserSettings): Promise<void>;
}

/** The user's brokers and their fees (007 data-model.md Broker). */
export interface BrokerStore {
  listBrokers(userId: string): Promise<Broker[]>;
  getBroker(userId: string, id: string): Promise<Broker | undefined>;
  putBroker(userId: string, broker: Broker): Promise<void>;
  updateBroker(userId: string, broker: Broker, expectedVersion: number): Promise<void>;
}

/** The trimmed, lower-cased name two budgets may not share (003 data-model.md Budget.nameKey). */
export function budgetNameKey(name: string): string {
  return name.trim().toLocaleLowerCase('es');
}

function budgetOut(item: Record<string, unknown> | undefined): Budget | undefined {
  const b = strip<Budget & { nameKey?: string }>(item);
  if (!b) return undefined;
  const { nameKey: _nameKey, ...budget } = b;
  return budget;
}

export class ReferenceRepository implements ReferenceStore, CatalogStore, RuleStore, BudgetStore, SettingsStore, BrokerStore {
  constructor(private readonly store: DynamoStore, private readonly table: string) {}

  private key(userId: string, id: string) {
    return { PK: Keys.user(userId), SK: Keys.account(id) };
  }

  async getAccount(userId: string, id: string): Promise<Account | undefined> {
    return strip<Account>(await this.store.get(this.table, this.key(userId, id)));
  }

  async listAccounts(userId: string): Promise<Account[]> {
    const items = await this.store.query(this.table, 'PK = :pk AND begins_with(SK, :sk)', {
      values: { ':pk': Keys.user(userId), ':sk': Keys.accountPrefix },
      all: true,
    });
    return items.map((i) => strip<Account>(i)!).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A user has few accounts, so no index is needed (class diagram 3c). */
  async findAccountByCard(userId: string, last4: string): Promise<Account | undefined> {
    return (await this.listAccounts(userId)).find((a) => a.cardLast4s.includes(last4));
  }

  async putAccount(userId: string, account: Account): Promise<void> {
    await this.store.put(this.table, { ...this.key(userId, account.id), ...account }, { expression: 'attribute_not_exists(SK)' });
  }

  /**
   * Writes the editable fields with a version condition. `transactionCount` is never written
   * here: other writes change it concurrently.
   */
  async updateAccount(userId: string, account: Account, expectedVersion: number): Promise<void> {
    const names: Record<string, string> = { '#name': 'name', '#bank': 'bank', '#currency': 'currency', '#cards': 'cardLast4s', '#version': 'version', '#iban': 'iban' };
    const values: Record<string, unknown> = {
      ':name': account.name,
      ':bank': account.bank,
      ':currency': account.currency,
      ':cards': account.cardLast4s,
      ':expected': expectedVersion,
      ':next': account.version,
    };
    let expression = 'SET #name = :name, #bank = :bank, #currency = :currency, #cards = :cards, #version = :next';
    if (account.iban) {
      expression += ', #iban = :iban';
      values[':iban'] = account.iban;
    } else {
      expression += ' REMOVE #iban';
    }
    try {
      await this.store.update(this.table, this.key(userId, account.id), expression, { names, values }, '#version = :expected');
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError();
      throw e;
    }
  }

  private async listPrefix<T>(pk: string, prefix: string, consistent = false): Promise<T[]> {
    const items = await this.store.query(this.table, 'PK = :pk AND begins_with(SK, :sk)', {
      values: { ':pk': pk, ':sk': prefix },
      all: true,
      consistent,
    });
    return items.map((i) => strip<T>(i)!);
  }

  /** The built-in categories (`GLOBAL`), then the user's own; the service sorts them. */
  async listCategories(userId: string): Promise<Category[]> {
    const [global, own] = await Promise.all([
      this.listPrefix<Category>(Keys.global(), Keys.categoryPrefix),
      this.listPrefix<Category>(Keys.user(userId), Keys.categoryPrefix),
    ]);
    return [...global, ...own];
  }

  async listTags(userId: string): Promise<Tag[]> {
    return this.listPrefix<Tag>(Keys.user(userId), Keys.tagPrefix);
  }

  /** The categories among `ids` that exist under `GLOBAL` or the user's partition (research R5). */
  async getCategories(userId: string, ids: string[]): Promise<Category[]> {
    const found = await Promise.all(
      [...new Set(ids)].map(async (id) => {
        const global = await this.store.get(this.table, { PK: Keys.global(), SK: Keys.category(id) });
        return strip<Category>(global ?? (await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.category(id) })));
      }),
    );
    return found.filter((c): c is Category => Boolean(c));
  }

  /** The tags among `ids` in the user's partition only (there are no global tags). */
  async getTags(userId: string, ids: string[]): Promise<Tag[]> {
    const found = await Promise.all([...new Set(ids)].map(async (id) => strip<Tag>(await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.tag(id) }))));
    return found.filter((t): t is Tag => Boolean(t));
  }

  async putCategory(userId: string, category: Category): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.category(category.id), ...category }, { expression: 'attribute_not_exists(SK)' });
  }

  async putTag(userId: string, tag: Tag): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.tag(tag.id), ...tag }, { expression: 'attribute_not_exists(SK)' });
  }

  async getRule(userId: string, merchantKey: string): Promise<Rule | undefined> {
    return strip<Rule>(await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.rule(merchantKey) }));
  }

  /** Every rule of the user in one query (`begins_with RULE#`), loaded once per import. */
  async listRules(userId: string): Promise<Rule[]> {
    return this.listPrefix<Rule>(Keys.user(userId), Keys.rulePrefix);
  }

  /** Puts the rule, replacing any earlier one for the merchant (FR-017). */
  async putRule(userId: string, rule: Rule): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.rule(rule.merchantKey), ...rule });
  }

  /** PROFILE's fields; one absent is filled with its default by the service (005 research R6). */
  async getSettings(userId: string): Promise<Partial<UserSettings> | undefined> {
    const item = strip<UserSettings>(await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.profile() }));
    if (!item) return undefined;
    return { ...(item.weekStart ? { weekStart: item.weekStart } : {}), ...(item.combinedCurrency ? { combinedCurrency: item.combinedCurrency } : {}) };
  }

  /** Puts PROFILE with the week start and the combined currency (no time zone, research R9). */
  async putSettings(userId: string, settings: UserSettings): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.profile(), weekStart: settings.weekStart, combinedCurrency: settings.combinedCurrency });
  }

  /** At most 20 items (003 Clarification 4), one query. */
  async listBudgets(userId: string): Promise<Budget[]> {
    const items = await this.store.query(this.table, 'PK = :pk AND begins_with(SK, :sk)', { values: { ':pk': Keys.user(userId), ':sk': Keys.budgetPrefix }, all: true });
    return items.map((i) => budgetOut(i)!);
  }

  async getBudget(userId: string, id: string): Promise<Budget | undefined> {
    return budgetOut(await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.budget(id) }));
  }

  async putBudget(userId: string, budget: Budget): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.budget(budget.id), ...budget, nameKey: budgetNameKey(budget.name) }, { expression: 'attribute_not_exists(SK)' });
  }

  /** Replaces the budget when its stored version is `expectedVersion`; otherwise ConflictError. */
  async updateBudget(userId: string, budget: Budget, expectedVersion: number): Promise<void> {
    try {
      await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.budget(budget.id), ...budget, nameKey: budgetNameKey(budget.name) }, { expression: 'attribute_exists(SK) AND #version = :expected', names: { '#version': 'version' }, values: { ':expected': expectedVersion } });
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError();
      throw e;
    }
  }

  /** Deletes the BUDGET# item only, when its version is `expectedVersion`; otherwise ConflictError (R8). */
  async deleteBudget(userId: string, id: string, expectedVersion: number): Promise<void> {
    try {
      await this.store.delete(this.table, { PK: Keys.user(userId), SK: Keys.budget(id) }, { expression: 'attribute_exists(SK) AND #version = :expected', names: { '#version': 'version' }, values: { ':expected': expectedVersion } });
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError();
      throw e;
    }
  }

  /** Adds `delta` to the account's transactionCount inside a transaction (research R6). */
  accountCountItem(userId: string, accountId: string, delta: number, requireExists = true): TransactItem {
    return {
      Update: {
        TableName: this.table,
        Key: this.key(userId, accountId),
        UpdateExpression: 'ADD transactionCount :d',
        ConditionExpression: requireExists ? 'attribute_exists(SK)' : undefined,
        ExpressionAttributeValues: { ':d': delta },
      },
    };
  }

  /** Consistent, so a fee edit shows on the next view (007 FR-040, SC-009). */
  async listBrokers(userId: string): Promise<Broker[]> {
    return (await this.listPrefix<Broker>(Keys.user(userId), Keys.brokerPrefix, true)).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getBroker(userId: string, id: string): Promise<Broker | undefined> {
    return strip<Broker>(await this.store.get(this.table, { PK: Keys.user(userId), SK: Keys.broker(id) }));
  }

  async putBroker(userId: string, broker: Broker): Promise<void> {
    await this.store.put(this.table, { PK: Keys.user(userId), SK: Keys.broker(broker.id), ...broker }, { expression: 'attribute_not_exists(SK)' });
  }

  /** The fees and version, if the stored broker still has the version the user read (FR-013). */
  async updateBroker(userId: string, broker: Broker, expectedVersion: number): Promise<void> {
    try {
      await this.store.update(this.table, { PK: Keys.user(userId), SK: Keys.broker(broker.id) }, 'SET #f = :f, #u = :u, #v = :v', { names: { '#f': 'fees', '#u': 'updatedAt', '#v': 'version' }, values: { ':f': broker.fees, ':u': broker.updatedAt, ':v': broker.version, ':expected': expectedVersion } }, '#v = :expected');
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError('This broker changed since you opened it. Reload and try again.');
      throw e;
    }
  }
}
