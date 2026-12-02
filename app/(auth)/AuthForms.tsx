"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmSignUp, signIn, signUp } from "@/app/actions/auth";
import type { FormState } from "@/app/lib/action-result";
import { FormField, fieldAria, inputClass } from "@/app/ui/FormField";
import { SubmitButton } from "@/app/ui/SubmitButton";

const initial: FormState = {};

function FormMessage({ state }: { state: FormState }) {
  return state.message ? (
    <p role="alert" className="mb-4 text-sm text-negative">
      {state.message}
    </p>
  ) : null;
}

export function SignInForm({ notice }: { notice?: string }) {
  const [state, action] = useActionState(signIn, initial);
  return (
    <form action={action} noValidate>
      {notice ? <p className="mb-4 text-sm text-positive" role="status">{notice}</p> : null}
      <FormMessage state={state} />
      <FormField id="email" label="Email">
        <input {...fieldAria("email")} name="email" type="email" autoComplete="email" defaultValue={state.values?.email} className={inputClass} required />
      </FormField>
      <FormField id="password" label="Password">
        <input {...fieldAria("password")} name="password" type="password" autoComplete="current-password" className={inputClass} required />
      </FormField>
      <div className="flex flex-col gap-3">
        <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
        <Link href="/sign-up" className="text-sm text-accent hover:underline">
          Create an account
        </Link>
      </div>
    </form>
  );
}

const PASSWORD_HINT = "At least 8 characters, with a number, an upper-case and a lower-case letter.";

export function SignUpForm() {
  const [state, action] = useActionState(signUp, initial);
  return (
    <form action={action} noValidate>
      <FormMessage state={state} />
      <FormField id="email" label="Email" error={state.fields?.email}>
        <input {...fieldAria("email", undefined, state.fields?.email)} name="email" type="email" autoComplete="email" defaultValue={state.values?.email} className={inputClass} required />
      </FormField>
      <FormField id="password" label="Password" hint={PASSWORD_HINT} error={state.fields?.password}>
        <input {...fieldAria("password", PASSWORD_HINT, state.fields?.password)} name="password" type="password" autoComplete="new-password" className={inputClass} required />
      </FormField>
      <div className="flex flex-col gap-3">
        <SubmitButton pendingLabel="Creating…">Create account</SubmitButton>
        <Link href="/sign-in" className="text-sm text-accent hover:underline">
          I already have an account
        </Link>
      </div>
    </form>
  );
}

export function ConfirmForm({ email }: { email: string }) {
  const [state, action] = useActionState(confirmSignUp, initial);
  return (
    <form action={action} noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="email" value={email} />
      <FormField id="code" label="Code" error={state.fields?.code}>
        <input {...fieldAria("code", undefined, state.fields?.code)} name="code" inputMode="numeric" autoComplete="one-time-code" defaultValue={state.values?.code} className={inputClass} required />
      </FormField>
      <SubmitButton pendingLabel="Confirming…">Confirm</SubmitButton>
    </form>
  );
}
