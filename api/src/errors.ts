import { saleTooLargeMessage } from '@shared/investments';

/** Typed errors that the central handler maps to `{code, message, fields?}` (contracts/api.md). */
export abstract class AppError extends Error {
  abstract readonly code: string;
  abstract readonly status: number;
  /** Extra JSON members sent with the error, such as the `importId` of a 409. */
  readonly extra?: Record<string, unknown>;

  constructor(message: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = new.target.name;
    this.extra = extra;
  }
}

export class ValidationError extends AppError {
  readonly code = 'VALIDATION';
  readonly status = 400;
  readonly fields: Record<string, string>;

  constructor(message = 'Check the highlighted fields.', fields: Record<string, string> = {}) {
    super(message);
    this.fields = fields;
  }
}

export class UnauthorizedError extends AppError {
  readonly code = 'UNAUTHORIZED';
  readonly status = 401;

  constructor(message = 'Sign in to continue.') {
    super(message);
  }
}

export class NotFoundError extends AppError {
  readonly code = 'NOT_FOUND';
  readonly status = 404;

  constructor(message = 'Not found.') {
    super(message);
  }
}

export class ConflictError extends AppError {
  readonly code: string = 'CONFLICT';
  readonly status = 409;

  constructor(message = 'This changed since you opened it. Reload and try again.', extra?: Record<string, unknown>) {
    super(message, extra);
  }
}

export class GoneError extends AppError {
  readonly code = 'GONE';
  readonly status = 410;

  constructor(message = 'This is no longer available.') {
    super(message);
  }
}

/** A dependency failed for now (a DKIM key lookup); the caller retries (contracts/gmail-ingest.md). */
export class ServiceUnavailableError extends AppError {
  readonly code: string = 'UNAVAILABLE';
  readonly status = 503;

  constructor(message = 'This could not be checked right now. Try again later.') {
    super(message);
  }
}

/**
 * A stored object is gone (S3 `NoSuchKey`), for example an email deleted by Disconnect (006
 * research R2). Not an `AppError`: where nothing handles it, it is a 500 like any other error.
 */
export class MissingObjectError extends Error {
  constructor(readonly key: string) {
    super('The stored object no longer exists.');
    this.name = 'MissingObjectError';
  }
}

/**
 * A sale larger than the units held on its date (007 research R3, R11): a 409 that names the
 * sale. A `ConflictError`, so a caller that treats any 409 as "reload" still works.
 */
export class SaleTooLargeError extends ConflictError {
  override readonly code: string = 'SALE_TOO_LARGE';

  constructor(readonly sale: { id: string; localDate: string; quantityE8: number }) {
    super(saleTooLargeMessage(sale.quantityE8, sale.localDate), { sale: { id: sale.id, localDate: sale.localDate, quantityE8: sale.quantityE8 } });
  }
}

/** The price source could not answer the quote route (007 research R11). */
export class PriceUnavailableError extends ServiceUnavailableError {
  override readonly code: string = 'PRICE_UNAVAILABLE';

  constructor(message = 'Prices are unavailable right now. You can still save.') {
    super(message);
  }
}
