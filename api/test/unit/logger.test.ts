import { Router } from '@aws-lambda-powertools/event-handler/http';
import { describe, expect, it, vi } from 'vitest';
import { registerErrorHandler } from '../../src/error-handler';
import { AppLogger, redact } from '../../src/logger';
import { httpEvent, lambdaContext } from '../helpers/events';

function spyLogger() {
  const base = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { base, logger: new AppLogger(base) };
}

const SENSITIVE = {
  amountMinor: 200000,
  amount: '2,000.00',
  merchantRaw: 'FM ESC AVENIDA ESCAZU',
  merchant: 'FM ESC',
  iban: 'CR00010200000123456781',
  cardLast4s: ['1111'],
  cardLast4: '1111',
  body: 'raw request body',
  mime: 'MIME-Version: 1.0',
  html: '<p>Comercio</p>',
  emailBody: 'Hola ANA',
  description: 'TEF A : 123456781',
  statementRef: '406477115',
};

describe('AppLogger (constitution VII)', () => {
  it('drops amounts, merchants, account numbers, cards, and email bodies', () => {
    const { base, logger } = spyLogger();
    logger.info('saved', { ...SENSITIVE, count: 3, nested: { merchantRaw: 'x', ok: true }, list: [{ iban: 'CR1', id: 'a' }] });
    expect(base.info).toHaveBeenCalledTimes(1);
    const [, attrs] = base.info.mock.calls[0];
    expect(attrs).toEqual({ count: 3, nested: { ok: true }, list: [{ id: 'a' }] });
    const text = JSON.stringify(base.info.mock.calls);
    for (const value of ['200000', 'FM ESC', 'CR0001', '1111', 'raw request body', 'Hola ANA', '123456781']) {
      expect(text).not.toContain(value);
    }
  });

  it('redact leaves safe values alone', () => {
    expect(redact({ userIdHash: 'abc', status: 'DONE', rows: 65 })).toEqual({ userIdHash: 'abc', status: 'DONE', rows: 65 });
  });

  it('logs a failed request with none of its body', async () => {
    const { base, logger } = spyLogger();
    const app = new Router();
    registerErrorHandler(app, logger);
    app.post('/api/accounts', async () => {
      throw new Error('Database said no for CR00010200000123456781');
    });
    await app.resolve(
      httpEvent({ method: 'POST', path: '/api/accounts', body: { name: 'BAC colones', iban: 'CR00010200000123456781', cardLast4s: ['1111'] } }),
      lambdaContext,
    );
    expect(base.error).toHaveBeenCalled();
    const text = JSON.stringify(base.error.mock.calls);
    expect(text).not.toContain('CR00010200000123456781');
    expect(text).not.toContain('BAC colones');
    expect(text).not.toContain('1111');
    expect(text).toContain('/api/accounts');
  });
});
