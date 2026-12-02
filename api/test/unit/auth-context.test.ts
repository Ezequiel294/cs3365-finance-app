import { describe, expect, it } from 'vitest';
import { AuthContext } from '../../src/auth-context';
import { UnauthorizedError } from '../../src/errors';
import { httpEvent } from '../helpers/events';

describe('AuthContext.fromEvent', () => {
  it('takes userId from the JWT sub claim', () => {
    expect(AuthContext.fromEvent(httpEvent({ path: '/api/accounts', sub: 'sub-123' })).userId).toBe('sub-123');
  });

  it('ignores a userId in the body or the query', () => {
    const event = httpEvent({
      method: 'POST',
      path: '/api/accounts',
      sub: 'sub-123',
      body: { userId: 'someone-else' },
      query: { userId: 'someone-else' },
      headers: { 'x-user-id': 'someone-else' },
    });
    expect(AuthContext.fromEvent(event).userId).toBe('sub-123');
  });

  it('refuses a request without a sub claim', () => {
    const event = httpEvent({ path: '/api/accounts', sub: null, query: { userId: 'someone-else' } });
    expect(() => AuthContext.fromEvent(event)).toThrow(UnauthorizedError);
  });
});
