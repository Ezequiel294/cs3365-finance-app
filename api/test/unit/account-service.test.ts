import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../src/errors';
import { AccountService } from '../../src/services/account-service';
import { account, FakeReference } from '../helpers/fake-reference';

const USER = 'user-1';
let ref: FakeReference;
let service: AccountService;

beforeEach(() => {
  ref = new FakeReference();
  service = new AccountService(ref, () => 'new-id');
});

async function expectFieldError(promise: Promise<unknown>, field: string, message?: string) {
  const error = await promise.then(() => undefined, (e) => e);
  expect(error).toBeInstanceOf(ValidationError);
  expect((error as ValidationError).fields).toHaveProperty(field);
  if (message) expect((error as ValidationError).fields[field]).toBe(message);
}

describe('AccountService.create', () => {
  it('creates an account with version 1 and no transactions', async () => {
    const created = await service.create(USER, { name: 'BAC colones', bank: 'BAC', currency: 'CRC', iban: 'CR00010200000123456781', cardLast4s: ['1111'] });
    expect(created).toEqual({ id: 'new-id', name: 'BAC colones', bank: 'BAC', currency: 'CRC', iban: 'CR00010200000123456781', cardLast4s: ['1111'], transactionCount: 0, version: 1 });
    expect(await service.list(USER)).toEqual([created]);
  });

  it('refuses a card already on another account, naming that account', async () => {
    ref.seed(USER, account());
    await expectFieldError(
      service.create(USER, { name: 'BN colones', bank: 'BN', currency: 'CRC', cardLast4s: ['2222', '1111'] }),
      'cardLast4s',
      'Card 1111 is already on BAC colones.',
    );
    expect(await service.list(USER)).toHaveLength(1);
  });

  it("does not see another user's cards", async () => {
    ref.seed('other-user', account());
    await expect(service.create(USER, { name: 'Mine', bank: 'BAC', currency: 'CRC', cardLast4s: ['1111'] })).resolves.toMatchObject({ cardLast4s: ['1111'] });
  });
});

describe('AccountService.update', () => {
  it('adds a card, and the account shows it', async () => {
    ref.seed(USER, account());
    const updated = await service.update(USER, 'acc-1', { cardLast4s: ['1111', '3333'] }, 1);
    expect(updated.cardLast4s).toEqual(['1111', '3333']);
    expect(updated.version).toBe(2);
    expect(await ref.findAccountByCard(USER, '3333')).toMatchObject({ id: 'acc-1' });
  });

  it('refuses a card held by another account but accepts its own cards', async () => {
    ref.seed(USER, account(), account({ id: 'acc-2', name: 'BN colones', bank: 'BN', iban: undefined, cardLast4s: ['2222'] }));
    await expectFieldError(service.update(USER, 'acc-2', { cardLast4s: ['2222', '1111'] }, 1), 'cardLast4s', 'Card 1111 is already on BAC colones.');
    await expect(service.update(USER, 'acc-1', { name: 'BAC ₡', cardLast4s: ['1111'] }, 1)).resolves.toMatchObject({ name: 'BAC ₡' });
  });

  it('refuses a bank or currency change while transactionCount > 0 (Account.transactionCount)', async () => {
    ref.seed(USER, account({ transactionCount: 3 }));
    const message = "The bank and currency can't change once the account has transactions.";
    await expectFieldError(service.update(USER, 'acc-1', { bank: 'BN' }, 1), 'bank', message);
    await expectFieldError(service.update(USER, 'acc-1', { currency: 'USD' }, 1), 'currency', message);
  });

  it('still edits name, IBAN, and cards of an account with transactions', async () => {
    ref.seed(USER, account({ transactionCount: 3 }));
    const updated = await service.update(USER, 'acc-1', { name: 'Main', iban: null, cardLast4s: [], bank: 'BAC', currency: 'CRC' }, 1);
    expect(updated).toMatchObject({ name: 'Main', cardLast4s: [], bank: 'BAC', currency: 'CRC' });
    expect(updated.iban).toBeUndefined();
  });

  it('allows a bank and currency change while the account has no transactions', async () => {
    ref.seed(USER, account());
    await expect(service.update(USER, 'acc-1', { bank: 'BN', currency: 'USD' }, 1)).resolves.toMatchObject({ bank: 'BN', currency: 'USD' });
  });

  it('refuses a stale version with ConflictError', async () => {
    ref.seed(USER, account({ version: 2 }));
    await expect(service.update(USER, 'acc-1', { name: 'x' }, 1)).rejects.toBeInstanceOf(ConflictError);
  });

  it('answers an unknown account with NotFoundError', async () => {
    await expect(service.update(USER, 'missing', { name: 'x' }, 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});
