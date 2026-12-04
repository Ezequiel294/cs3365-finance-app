import type { HeldEmails, PurgeResult } from "@shared/types";

// The Connections page's wording (006 contracts/api.md "Wording", research R7).

export const SUBTITLE = "Everything that can bring data into the app, what it keeps, and how to stop it.";
export const GMAIL_CAN_READ =
  "Reads only the BAC and Banco Nacional alert emails your script forwards, and has access until you disconnect. It never sees your Gmail or bank password.";
export const GMAIL_RETENTION = "Each email is deleted 30 days after it arrives. Transactions recorded from it stay.";
export const STATEMENT_CAN_READ = "Reads only the statement files you choose. It has no access to your bank.";
export const STATEMENT_KEEPS = "Each file is deleted 30 days after you upload it. Transactions recorded from it stay.";
export const MANUAL_CAN_READ = "Only what you type.";
export const MANUAL_KEEPS = "The transactions you save, until you delete them.";
export const DOESNT_HAVE = [
  "No bank account is linked.",
  "No bank or email password is stored.",
  "Nothing is shared with anyone else.",
  "No transaction data is sent to any other company.",
];
export const DISCONNECT_FAILED = "Couldn't disconnect. The connection is still active. Try again.";
export const ALREADY_DISCONNECTED = "This connection was already disconnected.";
export const DELETE_NOW_FAILED = "Couldn't delete the alert emails. Try again.";

const STOPS = "New bank emails will stop arriving.";
const STAYS = "Your transactions, statement import, and manual entry stay.";
const INCLUDING = "including any waiting under Emails not understood.";

/** "1 alert email", "14 alert emails". */
function emails(n: number): string {
  return `${n} alert email${n === 1 ? "" : "s"}`;
}

/** "Nov 4", in Costa Rica's date. */
function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Costa_Rica" });
}

/** The start of the current key, never the key (FR-003). */
export function keyLine(prefix: string): string {
  return `Key •••• ${prefix}`;
}

/** "1 entry", "3 entries". */
function entries(n: number): string {
  return `${n} entr${n === 1 ? "y" : "ies"}`;
}

/** The held line; `undefined` is a count that could not be checked. */
export function heldLine(held: HeldEmails | undefined): string {
  if (!held) return "The number of alert emails held couldn't be checked. Disconnecting still deletes all of them.";
  if (held.count === 0) {
    const e = held.entries ?? 0;
    return e > 0 ? `Holds no alert emails. ${entries(e)} ${e === 1 ? "is" : "are"} still listed under Emails not understood.` : "Holds no alert emails.";
  }
  return `Holds ${emails(held.count)}${held.oldestReceivedAt ? `, the oldest from ${day(held.oldestReceivedAt)}` : ""}.`;
}

export function pastConnectionLine(prefix: string, revokedAt?: string): string {
  return `•••• ${prefix} · Disconnected${revokedAt ? ` ${day(revokedAt)}` : ""}`;
}

/** The Disconnect confirmation (S1.4, FR-006); `undefined` is a count that could not be checked. */
export function disconnectConsequence(count: number | undefined): string {
  if (count === undefined) return `${STOPS} Every alert email the app holds will be deleted, ${INCLUDING} ${STAYS}`;
  if (count === 0) return `${STOPS} The app holds no alert emails, so none will be deleted. ${STAYS}`;
  return `${STOPS} ${emails(count)} the app holds will be deleted, ${INCLUDING} ${STAYS}`;
}

/** The "Delete held emails?" confirmation (S1.9); entries left alone are named as such (T032). */
export function deleteNowConsequence(held: HeldEmails | undefined, connected: boolean): string {
  const stays = `Your transactions stay${connected ? ", and your Gmail connection keeps working" : ""}.`;
  if (held && held.count === 0 && (held.entries ?? 0) > 0) return `The ${entries(held.entries!)} left under Emails not understood will be deleted. ${stays}`;
  const what = held === undefined ? "Every alert email the app holds" : emails(held.count);
  return `${what} will be deleted, ${INCLUDING} ${stays}`;
}

export function disconnectToast(result: PurgeResult): string {
  if (result.left === null) return "Disconnected. Some alert emails may not have been deleted. Check this page.";
  if (result.left > 0) return `Disconnected. ${emails(result.left)} could not be deleted. Delete them from this page.`;
  return `Disconnected. ${emails(result.deleted)} deleted.`;
}

export function deleteNowToast(result: PurgeResult): string {
  if (result.left === null) return DELETE_NOW_FAILED;
  if (result.left > 0) return `${emails(result.left)} could not be deleted. Try again.`;
  return `${emails(result.deleted)} deleted.`;
}

/** "Delete them now" shows while any email or entry is held, or the count failed (FR-007a, T032). */
export function showsDeleteNow(held: HeldEmails | undefined): boolean {
  return held === undefined || held.count > 0 || (held.entries ?? 0) > 0;
}
