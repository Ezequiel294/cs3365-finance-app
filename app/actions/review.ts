"use server";

import type { Rule, Transaction, TransactionKind } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

export interface ReviewList {
  /** Waiting for a category, newest first (02-S06). */
  uncategorized: Transaction[];
  duplicates: { a: unknown; b: unknown }[];
  unparsed: { messageId: string; receivedAt: string; reason: string }[];
  count: number;
}

export async function listReview(): Promise<ReviewList> {
  const { client, token } = await api();
  const r = await client.get<ReviewList>("/api/review", token);
  return loaded(r);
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

/**
 * "Always" for a merchant (class diagram 2a ReviewActions.saveRule, 02-S05): saves the rule
 * and files that merchant's waiting transactions; the lists and counts are read again.
 */
export async function saveRule(merchantKey: string, categoryId: string | undefined, tagIds: string[], kind?: TransactionKind): Promise<ActionResult<{ rule: Rule; filed: number }>> {
  const { client, token } = await api();
  const body = { ...(categoryId ? { categoryId } : {}), tagIds, ...(kind ? { kind } : {}) };
  const r = await client.put<{ rule: Rule; filed: number }>(`/api/rules/${encodeURIComponent(merchantKey)}`, body, token);
  if (r.ok) {
    revalidatePath("/", "layout");
    return { ok: true, data: r.data };
  }
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}
