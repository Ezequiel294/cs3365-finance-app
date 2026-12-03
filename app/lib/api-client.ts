export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      fields?: Record<string, string>;
      /** Extra members of the error body, such as the `importId` of a 409. */
      data?: Record<string, unknown>;
    };

type FetchLike = (url: string, init: RequestInit & { headers: Record<string, string> }) => Promise<Response>;

const NETWORK_MESSAGE = 'The service could not be reached. Check your connection and try again.';

/** Calls `/api/*` with the user's ID token as a bearer token (contracts/api.md). */
export class ApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string, private readonly fetchImpl: FetchLike = fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  /** `init.signal` lets a loader stop waiting (005 research R3). */
  get<T>(path: string, token: string, init: { signal?: AbortSignal } = {}) {
    return this.request<T>('GET', path, token, undefined, init.signal);
  }

  post<T>(path: string, body: unknown, token: string) {
    return this.request<T>('POST', path, token, body);
  }

  patch<T>(path: string, body: unknown, token: string) {
    return this.request<T>('PATCH', path, token, body);
  }

  put<T>(path: string, body: unknown, token: string) {
    return this.request<T>('PUT', path, token, body);
  }

  delete<T>(path: string, token: string) {
    return this.request<T>('DELETE', path, token);
  }

  private async request<T>(method: string, path: string, token: string, body?: unknown, signal?: AbortSignal): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      });
    } catch {
      return { ok: false, status: 0, code: 'NETWORK', message: NETWORK_MESSAGE };
    }
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    if (response.ok) return { ok: true, status: response.status, data: parsed as T };
    const { code, message, fields, ...extra } = (parsed ?? {}) as Record<string, unknown>;
    const result: ApiResult<T> = {
      ok: false,
      status: response.status,
      code: typeof code === 'string' ? code : response.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL',
      message: typeof message === 'string' ? message : 'Something went wrong. Try again.',
    };
    if (fields && typeof fields === 'object') result.fields = fields as Record<string, string>;
    if (Object.keys(extra).length) result.data = extra;
    return result;
  }
}
