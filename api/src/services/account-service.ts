import type { AccountChanges, NewAccount } from '@shared/schemas/account';
import type { Account } from '@shared/types';
import { ulid } from 'ulid';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import type { ReferenceStore } from '../repositories/reference-repository';

const LOCKED = "The bank and currency can't change once the account has transactions.";

/** Accounts (class diagram 5c, 01-S02a). */
export class AccountService {
  constructor(private readonly ref: ReferenceStore, private readonly newId: () => string = ulid) {}

  list(userId: string): Promise<Account[]> {
    return this.ref.listAccounts(userId);
  }

  async create(userId: string, input: NewAccount): Promise<Account> {
    await this.validateCards(userId, input.cardLast4s, undefined);
    const account: Account = {
      id: this.newId(),
      name: input.name,
      bank: input.bank,
      currency: input.currency,
      ...(input.iban ? { iban: input.iban } : {}),
      cardLast4s: input.cardLast4s,
      transactionCount: 0,
      version: 1,
    };
    await this.ref.putAccount(userId, account);
    return account;
  }

  async update(userId: string, accountId: string, changes: Omit<AccountChanges, 'version'>, version: number): Promise<Account> {
    const current = await this.ref.getAccount(userId, accountId);
    if (!current) throw new NotFoundError('This account no longer exists.');
    if (current.version !== version) throw new ConflictError();

    const locked: Record<string, string> = {};
    if (current.transactionCount > 0) {
      if (changes.bank && changes.bank !== current.bank) locked.bank = LOCKED;
      if (changes.currency && changes.currency !== current.currency) locked.currency = LOCKED;
    }
    if (Object.keys(locked).length) throw new ValidationError(LOCKED, locked);

    const cards = changes.cardLast4s ?? current.cardLast4s;
    await this.validateCards(userId, cards, accountId);

    const next: Account = {
      ...current,
      name: changes.name ?? current.name,
      bank: changes.bank ?? current.bank,
      currency: changes.currency ?? current.currency,
      cardLast4s: cards,
      version: version + 1,
    };
    if (changes.iban === null) delete next.iban;
    else if (changes.iban) next.iban = changes.iban;

    await this.ref.updateAccount(userId, next, version);
    return next;
  }

  /** A card routes alerts to exactly one account (FR-003). */
  private async validateCards(userId: string, cards: string[], accountId: string | undefined): Promise<void> {
    if (!cards.length) return;
    const others = (await this.ref.listAccounts(userId)).filter((a) => a.id !== accountId);
    for (const card of cards) {
      const holder = others.find((a) => a.cardLast4s.includes(card));
      if (holder) {
        throw new ValidationError('Check the highlighted fields.', { cardLast4s: `Card ${card} is already on ${holder.name}.` });
      }
    }
  }
}
