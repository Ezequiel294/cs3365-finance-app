import { Router } from '@aws-lambda-powertools/event-handler/http';
import { describe, expect, it } from 'vitest';
import { registerErrorHandler, toResponse } from '../../src/error-handler';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../src/errors';
import { AppLogger } from '../../src/logger';
import { httpEvent, lambdaContext, parseBody } from '../helpers/events';

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

describe('toResponse (contracts/api.md errors)', () => {
  it('maps ValidationError to 400 with fields', () => {
    const r = toResponse(new ValidationError('Check the form.', { iban: 'Not a Costa Rican IBAN.' }));
    expect(r.status).toBe(400);
    expect(r.body).toEqual({
      code: 'VALIDATION',
      message: 'Check the form.',
      fields: { iban: 'Not a Costa Rican IBAN.' },
    });
  });

  it('maps UnauthorizedError to 401', () => {
    const r = toResponse(new UnauthorizedError());
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('UNAUTHORIZED');
    expect(typeof r.body.message).toBe('string');
  });

  it('maps NotFoundError to 404', () => {
    expect(toResponse(new NotFoundError('No such account.'))).toEqual({
      status: 404,
      body: { code: 'NOT_FOUND', message: 'No such account.' },
    });
  });

  it('maps ConflictError to 409 and keeps its extra data', () => {
    const r = toResponse(new ConflictError('This file was already imported.', { importId: 'imp-1' }));
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ code: 'CONFLICT', message: 'This file was already imported.', importId: 'imp-1' });
  });

  it('maps anything else to 500 without leaking its message', () => {
    const r = toResponse(new Error('ddb exploded with CR00010200000123456781'));
    expect(r.status).toBe(500);
    expect(r.body.code).toBe('INTERNAL');
    expect(JSON.stringify(r.body)).not.toContain('CR000102');
  });

  it('always returns {code, message}', () => {
    for (const e of [new ValidationError('x'), new UnauthorizedError(), new NotFoundError(), new ConflictError(), 'str']) {
      const { body } = toResponse(e);
      expect(body).toHaveProperty('code');
      expect(body).toHaveProperty('message');
    }
  });
});

describe('registerErrorHandler', () => {
  function appThrowing(error: unknown) {
    const app = new Router();
    registerErrorHandler(app, silent);
    app.post('/api/things', async () => {
      throw error;
    });
    return app;
  }

  it('turns a thrown AppError into its status and JSON body', async () => {
    const app = appThrowing(new ValidationError('Check the form.', { name: 'Required.' }));
    const result = await app.resolve(httpEvent({ method: 'POST', path: '/api/things', body: {} }), lambdaContext);
    expect(result.statusCode).toBe(400);
    expect(parseBody(result)).toEqual({ code: 'VALIDATION', message: 'Check the form.', fields: { name: 'Required.' } });
  });

  it('turns an unknown error into a 500', async () => {
    const app = appThrowing(new TypeError('boom'));
    const result = await app.resolve(httpEvent({ method: 'POST', path: '/api/things', body: {} }), lambdaContext);
    expect(result.statusCode).toBe(500);
    expect((parseBody(result) as { code: string }).code).toBe('INTERNAL');
  });

  it('answers an unknown route with 404 {code, message}', async () => {
    const app = appThrowing(new Error('unused'));
    const result = await app.resolve(httpEvent({ path: '/api/nowhere' }), lambdaContext);
    expect(result.statusCode).toBe(404);
    expect(parseBody(result)).toMatchObject({ code: 'NOT_FOUND' });
  });
});
