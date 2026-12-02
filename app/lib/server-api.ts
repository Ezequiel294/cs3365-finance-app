import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiClient } from "./api-client";
import { SessionMissingError, sessionService } from "./session";

let client: ApiClient | undefined;
function apiClient(): ApiClient {
  client ??= new ApiClient(process.env.API_BASE_URL ?? "");
  return client;
}

/** The ID token for the signed-in user, or a redirect to /sign-in (Server Actions and loaders). */
export async function requireToken(): Promise<string> {
  try {
    return await sessionService().requireIdToken((await cookies()) as never);
  } catch (e) {
    if (e instanceof SessionMissingError) redirect("/sign-in");
    throw e;
  }
}

export async function api(): Promise<{ client: ApiClient; token: string }> {
  return { client: apiClient(), token: await requireToken() };
}
