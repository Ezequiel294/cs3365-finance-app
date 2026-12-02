/** What every Server Action returns; it never throws to the page (class diagram 2a). */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; fields?: Record<string, string>; data?: Record<string, unknown> };

/** The state a form keeps between submissions with useActionState. */
export interface FormState {
  ok?: boolean;
  message?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
}
