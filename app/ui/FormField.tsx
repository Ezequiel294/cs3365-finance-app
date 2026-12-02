import type { ReactNode } from "react";

export const inputClass =
  "w-full rounded-[6px] border border-border bg-surface px-3 py-2 text-base sm:text-sm text-text min-h-11 sm:min-h-9 " +
  "aria-[invalid=true]:border-negative";

export function fieldIds(id: string) {
  return { hint: `${id}-hint`, error: `${id}-error` };
}

/** Visible label above, optional hint under it, error under the input with aria-describedby. */
export function FormField({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  const ids = fieldIds(id);
  return (
    <div className="mb-4 flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {hint ? (
        <p id={ids.hint} className="text-xs text-text-secondary">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={ids.error} className="text-sm text-negative" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Props for an input inside a FormField: `aria-invalid` and `aria-describedby`. */
export function fieldAria(id: string, hint?: ReactNode, error?: string) {
  const ids = fieldIds(id);
  const describedBy = [hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ");
  return { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined } as const;
}
