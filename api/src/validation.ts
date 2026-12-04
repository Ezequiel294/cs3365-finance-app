import { fieldErrors, pathErrors } from '@shared/schemas/errors';
import type { z } from 'zod';
import { ValidationError } from './errors';

/** Validates a request body with a shared Zod schema; failures become a 400 with `fields`. */
export function parse<S extends z.ZodType>(schema: S, input: unknown, options: { fullPaths?: boolean } = {}): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError('Check the highlighted fields.', options.fullPaths ? pathErrors(result.error) : fieldErrors(result.error));
  return result.data;
}
