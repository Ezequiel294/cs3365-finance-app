import type { ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode } from "react";
import Link from "next/link";

export type ButtonVariant = "primary" | "secondary" | "destructive" | "link";

const base =
  "inline-flex items-center justify-center gap-2 rounded-[6px] px-4 text-sm font-medium min-h-11 sm:min-h-9 " +
  "disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:brightness-95",
  secondary: "border border-border bg-surface text-text hover:bg-page",
  destructive: "border border-negative bg-surface text-negative hover:bg-page",
  link: "px-0 text-accent underline-offset-2 hover:underline min-h-0 sm:min-h-0",
};

export function buttonClass(variant: ButtonVariant = "secondary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** While true the button is disabled and reads "Saving…" (class diagram 2b). */
  pending?: boolean;
  pendingLabel?: string;
  children: ReactNode;
}

export function Button({ variant = "secondary", pending = false, pendingLabel = "Saving…", className = "", children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, className)} disabled={disabled || pending} aria-busy={pending || undefined} {...rest}>
      {pending ? pendingLabel : children}
    </button>
  );
}

interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variant?: ButtonVariant;
  children: ReactNode;
}

export function ButtonLink({ href, variant = "secondary", className = "", children, ...rest }: ButtonLinkProps) {
  return (
    <Link href={href} className={buttonClass(variant, className)} {...rest}>
      {children}
    </Link>
  );
}
