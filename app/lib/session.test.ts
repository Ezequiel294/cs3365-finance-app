import { InitiateAuthCommand } from '@aws-sdk/client-cognito-identity-provider';
import { describe, expect, it, vi } from 'vitest';
import { SessionMissingError, SessionService, type CookieJar } from './session';

function jwt(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'RS256' })}.${enc(payload)}.sig`;
}

function fakeJar(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const set = vi.fn((name: string, value: string, _options?: Record<string, unknown>) => {
    values.set(name, value);
  });
  const del = vi.fn((name: string) => {
    values.delete(name);
  });
  const jar: CookieJar = {
    get: (name) => (values.has(name) ? { name, value: values.get(name)! } : undefined),
    set,
    delete: del,
  };
  return { jar, values, set, del };
}

const NOW = Date.UTC(2026, 11, 1, 18, 0, 0);
const idToken = (expSecondsFromNow: number, sub = 'user-1') =>
  jwt({ sub, exp: Math.floor(NOW / 1000) + expSecondsFromNow });

function service(send = vi.fn()) {
  return { send, svc: new SessionService({ cognito: { send }, clientId: 'client-1', now: () => NOW }) };
}

describe('SessionService', () => {
  it('stores the tokens in HttpOnly, Secure, SameSite=Strict cookies', () => {
    const { svc } = service();
    const { jar, set } = fakeJar();
    svc.store(jar, { idToken: idToken(3600), accessToken: 'access', refreshToken: 'refresh' });
    expect(set).toHaveBeenCalledTimes(3);
    for (const call of set.mock.calls) {
      expect(call[2]).toMatchObject({ httpOnly: true, secure: true, sameSite: 'strict', path: '/' });
    }
  });

  it('reads the session and its user id from the ID token', () => {
    const { svc } = service();
    const { jar } = fakeJar();
    const token = idToken(3600, 'sub-9');
    svc.store(jar, { idToken: token, accessToken: 'a', refreshToken: 'r' });
    expect(svc.getSession(jar)).toEqual({
      userId: 'sub-9',
      idToken: token,
      refreshToken: 'r',
      expiresAt: Math.floor(NOW / 1000) + 3600,
    });
  });

  it('returns the ID token while it is valid, without calling Cognito', async () => {
    const { svc, send } = service();
    const { jar } = fakeJar();
    const token = idToken(3600);
    svc.store(jar, { idToken: token, accessToken: 'a', refreshToken: 'r' });
    await expect(svc.requireIdToken(jar)).resolves.toBe(token);
    expect(send).not.toHaveBeenCalled();
  });

  it('refreshes an expired ID token with the refresh token', async () => {
    const fresh = idToken(3600, 'user-1');
    const send = vi.fn().mockResolvedValue({ AuthenticationResult: { IdToken: fresh, AccessToken: 'a2' } });
    const { svc } = service(send);
    const { jar, values } = fakeJar();
    svc.store(jar, { idToken: idToken(-10), accessToken: 'a', refreshToken: 'r' });
    await expect(svc.requireIdToken(jar)).resolves.toBe(fresh);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(InitiateAuthCommand);
    expect(command.input).toMatchObject({
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: 'client-1',
      AuthParameters: { REFRESH_TOKEN: 'r' },
    });
    expect([...values.values()]).toContain(fresh);
  });

  it('still returns the refreshed token where cookies cannot be written (page render)', async () => {
    const fresh = idToken(3600);
    const send = vi.fn().mockResolvedValue({ AuthenticationResult: { IdToken: fresh } });
    const { svc } = service(send);
    const { jar } = fakeJar();
    svc.store(jar, { idToken: idToken(-10), accessToken: 'a', refreshToken: 'r' });
    jar.set = () => {
      throw new Error('Cookies can only be modified in a Server Action or Route Handler.');
    };
    await expect(svc.requireIdToken(jar)).resolves.toBe(fresh);
  });

  it('refuses when there is no session or the refresh fails', async () => {
    const { svc } = service(vi.fn().mockRejectedValue(new Error('NotAuthorizedException')));
    await expect(svc.requireIdToken(fakeJar().jar)).rejects.toBeInstanceOf(SessionMissingError);
    const { jar } = fakeJar();
    svc.store(jar, { idToken: idToken(-10), accessToken: 'a', refreshToken: 'r' });
    await expect(svc.requireIdToken(jar)).rejects.toBeInstanceOf(SessionMissingError);
  });

  it('signOut deletes every session cookie', () => {
    const { svc } = service();
    const { jar, values } = fakeJar();
    svc.store(jar, { idToken: idToken(3600), accessToken: 'a', refreshToken: 'r' });
    svc.signOut(jar);
    expect(values.size).toBe(0);
    expect(svc.getSession(jar)).toBeNull();
  });
});
