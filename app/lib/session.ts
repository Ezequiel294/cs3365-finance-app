import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';

/** The part of Next.js's `cookies()` store the session needs. */
export interface CookieJar {
  get(name: string): { name?: string; value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): unknown;
  delete(name: string): unknown;
}

export interface Session {
  userId: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface Tokens {
  idToken: string;
  accessToken?: string;
  refreshToken?: string;
}

export class SessionMissingError extends Error {
  constructor() {
    super('No signed-in session.');
    this.name = 'SessionMissingError';
  }
}

export const COOKIE = { id: 'fa_id', access: 'fa_access', refresh: 'fa_refresh' } as const;
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
  maxAge: 30 * 24 * 60 * 60,
} as const;
/** Refresh a little before the ID token expires, so a request never carries a dead token. */
const REFRESH_MARGIN_SECONDS = 60;

interface CognitoLike {
  send(command: InitiateAuthCommand): Promise<{ AuthenticationResult?: { IdToken?: string; AccessToken?: string } }>;
}

export function decodeJwt(token: string): Record<string, unknown> {
  const part = token.split('.')[1];
  if (!part) throw new SessionMissingError();
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

/**
 * Keeps the Cognito tokens in HttpOnly cookies, so browser JavaScript never sees them, and
 * gives `ApiClient` the ID token (research R11, class diagram 2a). The ID token is not
 * verified here: API Gateway's JWT authorizer verifies it on every API call.
 */
export class SessionService {
  private readonly cognito: CognitoLike;
  private readonly clientId: string;
  private readonly now: () => number;

  constructor(deps: { cognito: CognitoLike; clientId: string; now?: () => number }) {
    this.cognito = deps.cognito;
    this.clientId = deps.clientId;
    this.now = deps.now ?? Date.now;
  }

  store(jar: CookieJar, tokens: Tokens): void {
    jar.set(COOKIE.id, tokens.idToken, COOKIE_OPTIONS);
    if (tokens.accessToken) jar.set(COOKIE.access, tokens.accessToken, COOKIE_OPTIONS);
    if (tokens.refreshToken) jar.set(COOKIE.refresh, tokens.refreshToken, COOKIE_OPTIONS);
  }

  getSession(jar: CookieJar): Session | null {
    const idToken = jar.get(COOKIE.id)?.value;
    if (!idToken) return null;
    try {
      const claims = decodeJwt(idToken);
      return {
        userId: String(claims.sub),
        idToken,
        refreshToken: jar.get(COOKIE.refresh)?.value ?? '',
        expiresAt: Number(claims.exp),
      };
    } catch {
      return null;
    }
  }

  async refresh(session: Session): Promise<Session> {
    if (!session.refreshToken) throw new SessionMissingError();
    try {
      const out = await this.cognito.send(
        new InitiateAuthCommand({
          AuthFlow: 'REFRESH_TOKEN_AUTH',
          ClientId: this.clientId,
          AuthParameters: { REFRESH_TOKEN: session.refreshToken },
        }),
      );
      const idToken = out.AuthenticationResult?.IdToken;
      if (!idToken) throw new SessionMissingError();
      const claims = decodeJwt(idToken);
      return { ...session, idToken, userId: String(claims.sub), expiresAt: Number(claims.exp) };
    } catch {
      throw new SessionMissingError();
    }
  }

  /** The ID token to send as a bearer token, refreshed when it is about to expire. */
  async requireIdToken(jar: CookieJar): Promise<string> {
    const session = this.getSession(jar);
    if (!session) throw new SessionMissingError();
    if (session.expiresAt - REFRESH_MARGIN_SECONDS > this.now() / 1000) return session.idToken;
    const fresh = await this.refresh(session);
    try {
      this.store(jar, { idToken: fresh.idToken });
    } catch {
      // Cookies cannot be written while a Server Component renders; the next Server Action
      // stores the refreshed token.
    }
    return fresh.idToken;
  }

  signOut(jar: CookieJar): void {
    for (const name of Object.values(COOKIE)) jar.delete(name);
  }
}

let defaultService: SessionService | undefined;

export function sessionService(): SessionService {
  defaultService ??= new SessionService({
    cognito: new CognitoIdentityProviderClient({ region: process.env.COGNITO_REGION ?? 'us-east-2' }),
    clientId: process.env.COGNITO_CLIENT_ID ?? '',
  });
  return defaultService;
}
