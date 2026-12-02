import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/handlers/api';
import { AppLogger } from '../../src/logger';
import { AccountService } from '../../src/services/account-service';
import { httpEvent, lambdaContext, parseBody } from '../helpers/events';
import { account, FakeReference } from '../helpers/fake-reference';
import { TestFactory } from '../helpers/test-factory';

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
let ref: FakeReference;

function app() {
  return createApp(new TestFactory({ accountService: new AccountService(ref, () => 'new-id') }), silent);
}

async function call(options: Parameters<typeof httpEvent>[0]) {
  const result = await app().resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {
  ref = new FakeReference();
});

describe('Accounts routes (contracts/api.md)', () => {
  it('GET /api/accounts lists only the caller’s accounts', async () => {
    ref.seed('user-1', account());
    ref.seed('user-2', account({ id: 'acc-x', name: 'Not mine' }));
    const { status, body } = await call({ path: '/api/accounts', sub: 'user-1' });
    expect(status).toBe(200);
    expect(body.map((a: { name: string }) => a.name)).toEqual(['BAC colones']);
  });

  it('POST /api/accounts creates an account: 201', async () => {
    const { status, body } = await call({
      method: 'POST',
      path: '/api/accounts',
      body: { name: 'BAC colones', bank: 'BAC', currency: 'CRC', iban: 'CR00 0102 0000 0123 4567 81', cardLast4s: ['1111'] },
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({ id: 'new-id', iban: 'CR00010200000123456781', version: 1, transactionCount: 0 });
  });

  it('POST with an invalid field: 400 with fields', async () => {
    const { status, body } = await call({ method: 'POST', path: '/api/accounts', body: { name: 'x', bank: 'BAC', currency: 'CRC', iban: 'nope', cardLast4s: [] } });
    expect(status).toBe(400);
    expect(body.code).toBe('VALIDATION');
    expect(body.fields).toHaveProperty('iban');
  });

  it('POST with a card on another account: 400 fields.cardLast4s', async () => {
    ref.seed('user-1', account());
    const { status, body } = await call({ method: 'POST', path: '/api/accounts', body: { name: 'BN colones', bank: 'BN', currency: 'CRC', cardLast4s: ['1111'] } });
    expect(status).toBe(400);
    expect(body.fields).toEqual({ cardLast4s: 'Card 1111 is already on BAC colones.' });
  });

  it('PATCH /api/accounts/{id} edits: 200', async () => {
    ref.seed('user-1', account());
    const { status, body } = await call({ method: 'PATCH', path: '/api/accounts/acc-1', body: { cardLast4s: ['1111', '3333'], version: 1 } });
    expect(status).toBe(200);
    expect(body).toMatchObject({ cardLast4s: ['1111', '3333'], version: 2 });
  });

  it('PATCH without a version: 400', async () => {
    ref.seed('user-1', account());
    const { status, body } = await call({ method: 'PATCH', path: '/api/accounts/acc-1', body: { name: 'x' } });
    expect(status).toBe(400);
    expect(body.fields).toHaveProperty('version');
  });

  it('PATCH a bank change on an account with transactions: 400 fields.bank', async () => {
    ref.seed('user-1', account({ transactionCount: 1 }));
    const { status, body } = await call({ method: 'PATCH', path: '/api/accounts/acc-1', body: { bank: 'BN', version: 1 } });
    expect(status).toBe(400);
    expect(body.fields.bank).toBe("The bank and currency can't change once the account has transactions.");
  });

  it('PATCH an unknown or someone else’s account: 404', async () => {
    ref.seed('user-2', account());
    const { status } = await call({ method: 'PATCH', path: '/api/accounts/acc-1', body: { name: 'x', version: 1 }, sub: 'user-1' });
    expect(status).toBe(404);
  });

  it('PATCH with a stale version: 409', async () => {
    ref.seed('user-1', account({ version: 3 }));
    const { status, body } = await call({ method: 'PATCH', path: '/api/accounts/acc-1', body: { name: 'x', version: 2 } });
    expect(status).toBe(409);
    expect(body.code).toBe('CONFLICT');
  });
});
