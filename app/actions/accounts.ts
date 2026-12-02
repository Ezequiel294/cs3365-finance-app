"use server";

import type { AccountChanges, NewAccount } from "@shared/schemas/account";
import type { Account } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { api } from "@/app/lib/server-api";

function toResult<T>(r: Awaited<ReturnType<Awaited<ReturnType<typeof api>>["client"]["get"]>> & { data?: unknown }): ActionResult<T> {
  if (r.ok) return { ok: true, data: r.data as T };
  return { ok: false, code: r.code, message: r.message, fields: r.fields, data: r.data };
}

export async function listAccounts(): Promise<Account[]> {
  const { client, token } = await api();
  const r = await client.get<Account[]>("/api/accounts", token);
  return r.ok ? r.data : [];
}

export async function createAccount(input: NewAccount): Promise<ActionResult<Account>> {
  const { client, token } = await api();
  const r = await client.post<Account>("/api/accounts", input, token);
  if (r.ok) revalidatePath("/accounts");
  return toResult<Account>(r);
}

export async function updateAccount(id: string, changes: AccountChanges): Promise<ActionResult<Account>> {
  const { client, token } = await api();
  const r = await client.patch<Account>(`/api/accounts/${id}`, changes, token);
  if (r.ok) revalidatePath("/accounts");
  return toResult<Account>(r);
}
