"use server";

import {
  CognitoIdentityProviderClient,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  SignUpCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/app/lib/action-result";
import { sessionService } from "@/app/lib/session";

// Sign-up, confirm, and sign-in call Cognito directly: there is no user token yet and they
// touch no user data (plan.md Constitution Check III, research R11).

let client: CognitoIdentityProviderClient | undefined;
function cognito() {
  client ??= new CognitoIdentityProviderClient({ region: process.env.COGNITO_REGION ?? "us-east-2" });
  return client;
}
const clientId = () => process.env.COGNITO_CLIENT_ID ?? "";

function text(form: FormData, name: string) {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function errorName(e: unknown) {
  return (e as { name?: string })?.name ?? "";
}

const UNAVAILABLE = "Sign-in is not available right now. Try again in a moment.";

export async function signUp(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  const values = { email };
  const fields: Record<string, string> = {};
  if (!email.includes("@")) fields.email = "Enter your email address.";
  if (password.length < 8) fields.password = "Use at least 8 characters.";
  if (Object.keys(fields).length) return { ok: false, fields, values };
  try {
    await cognito().send(
      new SignUpCommand({ ClientId: clientId(), Username: email, Password: password, UserAttributes: [{ Name: "email", Value: email }] }),
    );
  } catch (e) {
    switch (errorName(e)) {
      case "UsernameExistsException":
        return { ok: false, fields: { email: "An account with this email already exists. Sign in instead." }, values };
      case "InvalidPasswordException":
        return { ok: false, fields: { password: "Use at least 8 characters, with a number, an upper-case and a lower-case letter." }, values };
      case "InvalidParameterException":
        return { ok: false, fields: { email: "Enter a valid email address." }, values };
      default:
        return { ok: false, message: UNAVAILABLE, values };
    }
  }
  redirect(`/sign-up/confirm?email=${encodeURIComponent(email)}`);
}

export async function confirmSignUp(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const code = text(form, "code");
  const values = { email, code };
  if (!code) return { ok: false, fields: { code: "Enter the code from the email." }, values };
  try {
    await cognito().send(new ConfirmSignUpCommand({ ClientId: clientId(), Username: email, ConfirmationCode: code }));
  } catch (e) {
    switch (errorName(e)) {
      case "CodeMismatchException":
        return { ok: false, fields: { code: "That code is not right. Check the email and try again." }, values };
      case "ExpiredCodeException":
        return { ok: false, fields: { code: "That code has expired. Sign up again to get a new one." }, values };
      default:
        return { ok: false, message: UNAVAILABLE, values };
    }
  }
  redirect("/sign-in?confirmed=1");
}

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  const values = { email };
  if (!email || !password) return { ok: false, message: "Enter your email and password.", values };
  try {
    const out = await cognito().send(
      new InitiateAuthCommand({
        AuthFlow: "USER_PASSWORD_AUTH",
        ClientId: clientId(),
        AuthParameters: { USERNAME: email, PASSWORD: password },
      }),
    );
    const result = out.AuthenticationResult;
    if (!result?.IdToken) return { ok: false, message: UNAVAILABLE, values };
    sessionService().store(await cookies(), {
      idToken: result.IdToken,
      accessToken: result.AccessToken,
      refreshToken: result.RefreshToken,
    });
  } catch (e) {
    switch (errorName(e)) {
      case "NotAuthorizedException":
      case "UserNotFoundException":
        return { ok: false, message: "Email or password is wrong.", values };
      case "UserNotConfirmedException":
        redirect(`/sign-up/confirm?email=${encodeURIComponent(email)}`);
      default:
        return { ok: false, message: UNAVAILABLE, values };
    }
  }
  redirect("/");
}

export async function signOut(): Promise<void> {
  sessionService().signOut(await cookies());
  redirect("/sign-in");
}
