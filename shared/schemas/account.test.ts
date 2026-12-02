import { describe, expect, it } from 'vitest';
import { AccountChanges, NewAccount } from './account';
import { fieldErrors } from './errors';

const valid = { name: 'BAC colones', bank: 'BAC', currency: 'CRC', iban: 'CR00010200000123456781', cardLast4s: ['1111'] };

function errorsOf(schema: typeof NewAccount | typeof AccountChanges, input: unknown) {
  const r = schema.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
}

describe('NewAccount (data-model.md Account)', () => {
  it('accepts the sample account', () => {
    expect(NewAccount.parse(valid)).toEqual(valid);
  });

  it('trims the name and requires 1 to 40 characters (Account.name)', () => {
    expect(NewAccount.parse({ ...valid, name: '  BAC colones  ' }).name).toBe('BAC colones');
    expect(errorsOf(NewAccount, { ...valid, name: '   ' })).toHaveProperty('name');
    expect(errorsOf(NewAccount, { ...valid, name: 'x'.repeat(41) })).toHaveProperty('name');
    expect(NewAccount.safeParse({ ...valid, name: 'x'.repeat(40) }).success).toBe(true);
  });

  it('allows only BAC or BN (Account.bank)', () => {
    expect(errorsOf(NewAccount, { ...valid, bank: 'BCR' })).toHaveProperty('bank');
    expect(NewAccount.parse({ ...valid, bank: 'BN' }).bank).toBe('BN');
  });

  it('allows only CRC or USD (Account.currency)', () => {
    expect(errorsOf(NewAccount, { ...valid, currency: 'EUR' })).toHaveProperty('currency');
    expect(NewAccount.parse({ ...valid, currency: 'USD' }).currency).toBe('USD');
  });

  it('removes spaces from the IBAN, upper-cases it, and requires CR plus 20 digits (Account.iban)', () => {
    expect(NewAccount.parse({ ...valid, iban: 'cr00 0102 0000 0123 4567 81' }).iban).toBe('CR00010200000123456781');
    expect(errorsOf(NewAccount, { ...valid, iban: 'CR0001020000012345678' })).toHaveProperty('iban');
    expect(errorsOf(NewAccount, { ...valid, iban: 'US00010200000123456781' })).toHaveProperty('iban');
    expect(errorsOf(NewAccount, { ...valid, iban: 'CR0001020000012345678X' })).toHaveProperty('iban');
  });

  it('makes the IBAN optional; an empty one is left out', () => {
    expect(NewAccount.parse({ ...valid, iban: undefined }).iban).toBeUndefined();
    expect(NewAccount.parse({ ...valid, iban: '' }).iban).toBeUndefined();
  });

  it('requires each card to be exactly 4 digits, with no repeats (Account.cardLast4s)', () => {
    expect(NewAccount.parse({ ...valid, cardLast4s: [] }).cardLast4s).toEqual([]);
    expect(NewAccount.parse({ name: 'BN dólares', bank: 'BN', currency: 'USD' }).cardLast4s).toEqual([]);
    expect(errorsOf(NewAccount, { ...valid, cardLast4s: ['111'] })).toHaveProperty('cardLast4s');
    expect(errorsOf(NewAccount, { ...valid, cardLast4s: ['11111'] })).toHaveProperty('cardLast4s');
    expect(errorsOf(NewAccount, { ...valid, cardLast4s: ['11a1'] })).toHaveProperty('cardLast4s');
    expect(errorsOf(NewAccount, { ...valid, cardLast4s: ['1111', '1111'] })).toHaveProperty('cardLast4s');
  });

  it('names each invalid field in words', () => {
    const errors = errorsOf(NewAccount, { name: '', bank: 'X', currency: 'X', iban: 'nope', cardLast4s: ['1'] });
    expect(Object.keys(errors).sort()).toEqual(['bank', 'cardLast4s', 'currency', 'iban', 'name']);
    for (const message of Object.values(errors)) expect(message).toMatch(/[A-Z].+\./);
  });
});

describe('AccountChanges (data-model.md Account.version)', () => {
  it('requires the version and accepts any subset of fields', () => {
    expect(AccountChanges.parse({ version: 2, cardLast4s: ['1111', '3333'] })).toEqual({ version: 2, cardLast4s: ['1111', '3333'] });
    expect(errorsOf(AccountChanges, { name: 'x' })).toHaveProperty('version');
    expect(errorsOf(AccountChanges, { version: 0 })).toHaveProperty('version');
  });

  it('applies the same field rules as NewAccount', () => {
    expect(errorsOf(AccountChanges, { version: 1, iban: 'bad' })).toHaveProperty('iban');
    expect(errorsOf(AccountChanges, { version: 1, cardLast4s: ['12'] })).toHaveProperty('cardLast4s');
    expect(AccountChanges.parse({ version: 1, iban: '' }).iban).toBeNull();
  });
});
