"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { api } from "@/app/lib/server-api";

export interface ReviewList {
  duplicates: { a: unknown; b: unknown }[];
  unparsed: { messageId: string; receivedAt: string; reason: string }[];
  count: number;
}

export async function listReview(): Promise<ReviewList> {
  const { client, token } = await api();
  const r = await client.get<ReviewList>("/api/review", token);
  return r.ok ? r.data : { duplicates: [], unparsed: [], count: 0 };
}

export async function retryMessage(messageId: string): Promise<ActionResult<{ status: string; reason?: string }>> {
  const { client, token } = await api();
  const r = await client.post<{ status: string; reason?: string }>(`/api/review/messages/${messageId}/retry`, {}, token);
  if (r.ok) revalidatePath("/review");
  return r.ok ? { ok: true, data: r.data } : { ok: false, code: r.code, message: r.message };
}

export async function mergeDuplicate(keepId: string, dropId: string, keepVersion: number, dropVersion: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.post<unknown>("/api/review/duplicates/merge", { keepId, dropId, keepVersion, dropVersion }, token);
  if (r.ok) revalidatePath("/review");
  return r.ok ? { ok: true, data: null } : { ok: false, code: r.code, message: r.message };
}

export async function dismissDuplicate(id: string, version: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.post<unknown>("/api/review/duplicates/dismiss", { id, version }, token);
  if (r.ok) revalidatePath("/review");
  return r.ok ? { ok: true, data: null } : { ok: false, code: r.code, message: r.message };
}
