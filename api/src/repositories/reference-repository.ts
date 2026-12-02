import type { Account } from '@shared/types';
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

export class ReferenceRepository implements ReferenceStore {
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
}
