import { Logger } from '@aws-lambda-powertools/logger';

/**
 * Keys never logged (constitution VII, sequences README convention 5): amounts, merchants,
 * account numbers and cards, statement references, and anything holding a request or email
 * body. Matching is by key name, at any depth.
 */
const SENSITIVE_KEY = /amount|merchant|iban|card|account.?number|statementref|description|body|mime|html|text|raw|token|password|email|reason/i;

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) continue;
      out[key] = redact(v);
    }
    return out;
  }
  return value;
}

export interface LogSink {
  info(message: string, ...extra: unknown[]): void;
  warn(message: string, ...extra: unknown[]): void;
  error(message: string, ...extra: unknown[]): void;
  debug(message: string, ...extra: unknown[]): void;
}

export class AppLogger {
  constructor(private readonly sink: LogSink = new Logger({ serviceName: 'finance-api' })) {}

  info(message: string, attributes: Record<string, unknown> = {}): void {
    this.sink.info(message, redact(attributes));
  }

  warn(message: string, attributes: Record<string, unknown> = {}): void {
    this.sink.warn(message, redact(attributes));
  }

  /**
   * Logs a failed request by its method, route, and error type only. The error message and
   * the request body are never logged, because either may carry user data.
   */
  requestFailed(error: unknown, request: { method: string; route: string }): void {
    const e = error as { name?: string; code?: string; stack?: string };
    // Only real stack frames: a multi-line error message (an email body, a CSV row) also
    // appears at the top of the stack and must not be taken for frames.
    const frames = (e?.stack ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^at\s/.test(l))
      .slice(0, 5);
    this.sink.error('request failed', {
      method: request.method,
      route: request.route,
      errorName: e?.name ?? typeof error,
      errorCode: e?.code,
      at: frames,
    });
  }
}

export const logger = new AppLogger();
