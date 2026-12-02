"use server";

import type { BudgetChanges, NewBudget } from "@shared/schemas/budget";
import type { Budget, BudgetOverview, BurndownSeries } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import type { ApiResult } from "@/app/lib/api-client";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

function toResult<T>(r: ApiResult<T>): ActionResult<T> {
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

/** Every budget's progress and the header counts (class diagram 2a BudgetActions). */
export async function getProgress(): Promise<BudgetOverview> {
  const { client, token } = await api();
  return loaded(await client.get<BudgetOverview>("/api/analytics/budgets", token));
}

export async function createBudget(input: NewBudget): Promise<ActionResult<Budget>> {
  const { client, token } = await api();
  const r = await client.post<Budget>("/api/budgets", input, token);
  if (r.ok) revalidatePath("/budgets");
  return toResult(r);
}

export async function updateBudget(id: string, changes: BudgetChanges): Promise<ActionResult<Budget>> {
  const { client, token } = await api();
  const r = await client.patch<Budget>(`/api/budgets/${encodeURIComponent(id)}`, changes, token);
  if (r.ok) revalidatePath("/budgets");
  return toResult(r);
}

/** The details chart of one budget (03-S11, research R7). */
export async function getBurndown(id: string): Promise<BurndownSeries> {
  const { client, token } = await api();
  return loaded(await client.get<BurndownSeries>(`/api/analytics/budgets/${encodeURIComponent(id)}?view=burndown`, token));
}

/** Deletes a budget (03-S15); nothing else changes. */
export async function deleteBudget(id: string, version: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.delete<null>(`/api/budgets/${encodeURIComponent(id)}?version=${version}`, token);
  if (r.ok) revalidatePath("/budgets");
  return toResult<null>(r);
}
