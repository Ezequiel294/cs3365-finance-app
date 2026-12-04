"use server";

import type { FeeSchedule, InvestmentChanges, NewBroker, NewInvestmentTransaction } from "@shared/schemas/investment";
import type { Broker, InvestmentMonth, InvestmentTransaction, InvestmentWriteResult, Liquidation, Quote, Valuation } from "@shared/types";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/lib/action-result";
import type { ApiResult } from "@/app/lib/api-client";
import { loaded } from "@/app/lib/load";
import { api } from "@/app/lib/server-api";

function toResult<T>(r: ApiResult<T>): ActionResult<T> {
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, code: r.code, message: r.message, fields: r.fields };
}

/** The Portfolio page's reads and writes (007 contracts/api.md "Server Actions"). */
export async function listBrokers(): Promise<Broker[]> {
  const { client, token } = await api();
  return loaded(await client.get<Broker[]>("/api/brokers", token));
}

export async function createBroker(input: NewBroker): Promise<ActionResult<Broker>> {
  const { client, token } = await api();
  const r = await client.post<Broker>("/api/brokers", input, token);
  if (r.ok) revalidatePath("/portfolio");
  return toResult(r);
}

/** Replaces a broker's six fees; a stale version is refused with "reload and try again". */
export async function updateBroker(id: string, fees: FeeSchedule, version: number): Promise<ActionResult<Broker>> {
  const { client, token } = await api();
  const r = await client.put<Broker>(`/api/brokers/${encodeURIComponent(id)}`, { fees, version }, token);
  if (r.ok) revalidatePath("/portfolio");
  return toResult(r);
}

export async function listInvestments(): Promise<InvestmentTransaction[]> {
  const { client, token } = await api();
  return loaded(await client.get<InvestmentTransaction[]>("/api/investments/transactions", token));
}

export async function recordInvestment(input: NewInvestmentTransaction): Promise<ActionResult<InvestmentWriteResult>> {
  const { client, token } = await api();
  const r = await client.post<InvestmentWriteResult>("/api/investments/transactions", input, token);
  if (r.ok) revalidatePath("/portfolio");
  return toResult(r);
}

export async function correctInvestment(id: string, changes: InvestmentChanges): Promise<ActionResult<InvestmentWriteResult>> {
  const { client, token } = await api();
  const r = await client.patch<InvestmentWriteResult>(`/api/investments/transactions/${encodeURIComponent(id)}`, changes, token);
  if (r.ok) revalidatePath("/portfolio");
  return toResult(r);
}

/** The form's ticker lookup; a failure never blocks saving (FR-008). */
export async function quote(ticker: string): Promise<ActionResult<Quote>> {
  const { client, token } = await api();
  return toResult(await client.get<Quote>(`/api/portfolio/quote?ticker=${encodeURIComponent(ticker)}`, token));
}

export async function getValuation(): Promise<Valuation> {
  const { client, token } = await api();
  return loaded(await client.get<Valuation>("/api/portfolio/valuation", token));
}

/** The investment sums of the last `months` months, oldest first (07-S04). */
export async function getFlows(months = 12): Promise<InvestmentMonth[]> {
  const { client, token } = await api();
  return loaded(await client.get<InvestmentMonth[]>(`/api/investments/flows?months=${months}`, token));
}

/** What selling everything today would bring to the bank, from the stored prices (07-S05, research R7). */
export async function getLiquidation(): Promise<Liquidation> {
  const { client, token } = await api();
  return loaded(await client.get<Liquidation>("/api/portfolio/liquidation", token));
}

/** Removes a transaction (07-S07); a later sale larger than what is left is refused, naming it. */
export async function removeInvestment(id: string, version: number): Promise<ActionResult<null>> {
  const { client, token } = await api();
  const r = await client.delete<null>(`/api/investments/transactions/${encodeURIComponent(id)}?version=${version}`, token);
  if (r.ok) revalidatePath("/portfolio");
  return toResult(r);
}
