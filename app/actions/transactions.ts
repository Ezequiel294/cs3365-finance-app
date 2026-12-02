"use server";

import type { NewTransaction } from "@shared/schemas/transaction";
import type { Transaction, TransactionList } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import { api } from "@/app/lib/server-api";

export async function createTransaction(input: NewTransaction): Promise<ActionResult<Transaction>> {
  const { client, token } = await api();
  const r = await client.post<Transaction>("/api/transactions", input, token);
  if (r.ok) {
    revalidatePath("/transactions");
    return { ok: true, data: r.data };
  }
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

export async function listTransactions(from: string, to: string): Promise<TransactionList> {
  const { client, token } = await api();
  const r = await client.get<TransactionList>(`/api/transactions?from=${from}&to=${to}`, token);
  return r.ok ? r.data : { transactions: [], latestMonthWithData: null };
}

export async function deleteTransaction(id: string, version: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.delete<null>(`/api/transactions/${id}?version=${version}`, token);
  if (r.ok) {
    revalidatePath("/transactions");
    return { ok: true, data: null };
  }
  return { ok: false, code: r.code, message: r.message };
}
