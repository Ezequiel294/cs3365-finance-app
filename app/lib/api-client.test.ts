import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';

function response(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
  });
}

describe('ApiClient', () => {
  it('sends the ID token as a bearer token and returns {ok, data}', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(200, [{ id: 'a1' }]));
    const client = new ApiClient('https://api.example.com/', fetchMock);
    const result = await client.get('/api/accounts', 'id-token');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/api/accounts',
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ authorization: 'Bearer id-token' }) }),
    );
    expect(result).toEqual({ ok: true, status: 200, data: [{ id: 'a1' }] });
  });

  it('sends a JSON body on post, patch, and put', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => response(201, { id: 'a1' }));
    const client = new ApiClient('https://api.example.com', fetchMock);
    await client.post('/api/accounts', { name: 'BAC colones' }, 't');
    await client.patch('/api/accounts/a1', { name: 'x', version: 1 }, 't');
    await client.put('/api/x', { a: 1 }, 't');
    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers['content-type']).toBe('application/json');
      expect(typeof init.body).toBe('string');
    }
    expect(fetchMock.mock.calls.map(([, init]) => init.method)).toEqual(['POST', 'PATCH', 'PUT']);
  });

  it('returns {ok: false, code, message, fields} for an API error', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(400, { code: 'VALIDATION', message: 'Check the form.', fields: { iban: 'Not valid.' } }),
    );
    const result = await new ApiClient('https://api.example.com', fetchMock).post('/api/accounts', {}, 't');
    expect(result).toEqual({ ok: false, status: 400, code: 'VALIDATION', message: 'Check the form.', fields: { iban: 'Not valid.' } });
  });

  it('keeps extra error data such as the import id of a 409', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(409, { code: 'CONFLICT', message: 'Already.', importId: 'i1' }));
    const result = await new ApiClient('https://api.example.com', fetchMock).post('/api/imports', {}, 't');
    expect(result).toMatchObject({ ok: false, status: 409, code: 'CONFLICT', data: { importId: 'i1' } });
  });

  it('returns ok with no data for 204', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(204));
    expect(await new ApiClient('https://api.example.com', fetchMock).delete('/api/x/1', 't')).toEqual({ ok: true, status: 204, data: undefined });
  });

  it('returns a NETWORK error when the API cannot be reached', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    const result = await new ApiClient('https://api.example.com', fetchMock).get('/api/accounts', 't');
    expect(result).toMatchObject({ ok: false, status: 0, code: 'NETWORK' });
    if (!result.ok) expect(result.message).toMatch(/try again/i);
  });
});
