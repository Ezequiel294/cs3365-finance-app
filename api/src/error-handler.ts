import type { Router } from '@aws-lambda-powertools/event-handler/http';
import { AppError, ValidationError } from './errors';
import { json } from './http';
import type { AppLogger } from './logger';

export interface ErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
  [extra: string]: unknown;
}

/** Maps any thrown value to its HTTP status and `{code, message, fields?}` body. */
export function toResponse(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof AppError) {
    const body: ErrorBody = { ...(error.extra ?? {}), code: error.code, message: error.message };
    if (error instanceof ValidationError) body.fields = error.fields;
    return { status: error.status, body };
  }
  return { status: 500, body: { code: 'INTERNAL', message: 'Something went wrong. Try again.' } };
}

/**
 * The path as logged: a rule's path segment is its merchant key, which names a merchant, so it
 * is replaced by the route's placeholder (constitution VII).
 */
export function routeForLog(pathname: string): string {
  return pathname.replace(/^(\/api\/rules\/)[^/]+/, '$1{merchantKey}');
}

/** Registers the central handler on a Powertools router (research R12). */
export function registerErrorHandler(app: Router, logger: AppLogger): void {
  app.errorHandler(Error, async (error, reqCtx) => {
    const { status, body } = toResponse(error);
    if (status >= 500) {
      logger.requestFailed(error, { method: reqCtx.req.method, route: routeForLog(new URL(reqCtx.req.url).pathname) });
    }
    return json(status, body);
  });
  app.notFound(async () => json(404, { code: 'NOT_FOUND', message: 'Not found.' }));
}
