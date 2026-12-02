"use server";

import type { NewTransaction, TransactionChanges } from "@shared/schemas/transaction";
import type { Transaction, TransactionList } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

export async function createTransaction(input: NewTransaction): Promise<ActionResult<Transaction>> {
  const { client, token } = await api();
  const r = await client.post<Transaction>("/api/transactions", input, token);
  if (r.ok) {
    // The row, the totals, and the shell's Review count all change (SC-006).
    revalidatePath("/", "layout");
    return { ok: true, data: r.data };
  }
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

export interface UpdateResult {
  transaction: Transaction;
  offerRule: { merchantKey: string } | null;
}

/** Category, tags, and type (02-S02); the totals and the review count move with it. */
export async function updateTransaction(id: string, changes: TransactionChanges): Promise<ActionResult<UpdateResult>> {
  const { client, token } = await api();
  const r = await client.patch<UpdateResult>(`/api/transactions/${id}`, changes, token);
  if (r.ok) {
    revalidatePath("/", "layout");
    return { ok: true, data: r.data };
  }
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

export async function listTransactions(from: string, to: string): Promise<TransactionList> {
  const { client, token } = await api();
  const r = await client.get<TransactionList>(`/api/transactions?from=${from}&to=${to}`, token);
  return loaded(r);
}

export async function deleteTransaction(id: string, version: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.delete<null>(`/api/transactions/${id}?version=${version}`, token);
  if (r.ok) {
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  }
  return { ok: false, code: r.code, message: r.message };
}
