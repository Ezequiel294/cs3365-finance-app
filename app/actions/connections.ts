"use server";

import { revalidatePath } from "next/cache";
import type { HeldEmails, PurgeResult } from "@shared/types";
import type { ActionResult } from "@/app/lib/action-result";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

export interface GmailSetup {
  connectionId: string;
  token: string;
  script: string;
}
export interface ConnectionView {
  connection: { id: string; status: string; tokenPrefix: string; lastSeenAt?: string; createdAt: string; revokedAt?: string };
  stale: boolean;
}

export async function connectGmail(): Promise<ActionResult<GmailSetup>> {
  const { client, token } = await api();
  const r = await client.post<GmailSetup>("/api/connections/gmail", {}, token);
  if (r.ok) revalidatePath("/connections");
  return r.ok ? { ok: true, data: r.data } : { ok: false, code: r.code, message: r.message };
}

export async function listConnections(): Promise<ConnectionView[]> {
  const { client, token } = await api();
  const r = await client.get<ConnectionView[]>("/api/connections", token);
  return loaded(r);
}

export async function rotateGmail(id: string): Promise<ActionResult<GmailSetup>> {
  const { client, token } = await api();
  const r = await client.post<GmailSetup>(`/api/connections/gmail/${id}/rotate`, {}, token);
  if (r.ok) revalidatePath("/connections");
  return r.ok ? { ok: true, data: r.data } : { ok: false, code: r.code, message: r.message };
}

/**
 * Disconnect, or "Delete them now": both change what the review inbox lists and, for
 * Disconnect, the stopped notice of every page, so the layout is revalidated too (006).
 */
function revalidateAfterPurge() {
  revalidatePath("/connections");
  revalidatePath("/review");
  revalidatePath("/", "layout");
}

/** The key is refused first; `left` says what the deletion left (006 contracts/api.md). */
export async function revokeConnection(id: string): Promise<ActionResult<PurgeResult>> {
  const { client, token } = await api();
  const r = await client.delete<PurgeResult>(`/api/connections/${id}`, token);
  // A 409 means another tab already disconnected it: the page shows the current state.
  if (r.ok || r.status === 409) revalidateAfterPurge();
  return r.ok ? { ok: true, data: r.data } : { ok: false, code: r.code, message: r.message };
}

/**
 * The held alert emails, or `undefined` when they could not be counted; a failed count never
 * fails the page (research R7). Only a missing session redirects, as every loader does.
 */
export async function getHeldEmails(): Promise<HeldEmails | undefined> {
  const { client, token } = await api();
  try {
    const r = await client.get<HeldEmails>("/api/connections/gmail/emails", token);
    return r.ok ? r.data : undefined;
  } catch {
    return undefined;
  }
}

/** "Delete them now": deletes every held email; the connection, if any, keeps working. */
export async function deleteHeldEmails(): Promise<ActionResult<PurgeResult>> {
  const { client, token } = await api();
  const r = await client.delete<PurgeResult>("/api/connections/gmail/emails", token);
  if (r.ok) revalidateAfterPurge();
  return r.ok ? { ok: true, data: r.data } : { ok: false, code: r.code, message: r.message };
}
