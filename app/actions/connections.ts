"use server";

import { revalidatePath } from "next/cache";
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

export async function revokeConnection(id: string): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.delete<null>(`/api/connections/${id}`, token);
  if (r.ok) revalidatePath("/connections");
  return r.ok ? { ok: true, data: null } : { ok: false, code: r.code, message: r.message };
}
