"use client";

import { useFormStatus } from "react-dom";
import { Button, type ButtonVariant } from "./Button";

/** A form's submit button that disables itself and reads "Saving…" while the action runs. */
export function SubmitButton({ children, variant = "primary", pendingLabel, className }: { children: React.ReactNode; variant?: ButtonVariant; pendingLabel?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} pending={pending} pendingLabel={pendingLabel} className={className}>
      {children}
    </Button>
  );
}
