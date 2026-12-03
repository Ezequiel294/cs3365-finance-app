import { flow } from "@shared/money";
import type { Transaction } from "@shared/types";

/**
 * How a row shows its amount (FR-040: money in or out). Income and refunds are positive,
 * spending negative, and a transfer between own accounts is muted (not counted) but still
 * signed by its direction, so it says whether money came in or went out.
 */
export function rowAmount(t: Pick<Transaction, "amountMinor" | "kind" | "direction">): { amountMinor: number; signed: boolean; tone: "positive" | "muted" | undefined } {
  const f = flow(t.kind);
  if (f === "income" || f === "refund") return { amountMinor: t.amountMinor, signed: true, tone: "positive" };
  if (f === "excluded") return { amountMinor: t.direction === "in" ? t.amountMinor : -t.amountMinor, signed: true, tone: "muted" };
  return { amountMinor: -t.amountMinor, signed: false, tone: undefined };
}

/** The Connections page's time line: the script's last contact, which a heartbeat also updates (SC-006). */
export function lastContactLabel(iso?: string): string {
  if (!iso) return "Your script has not made contact yet";
  return `Last contact from your script ${new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Costa_Rica" })}`;
}
