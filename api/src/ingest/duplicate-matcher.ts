import type { Transaction, TransactionSource } from "@shared/types";
import type { TransactionStore } from "../repositories/transaction-repository";
import type { ParsedTransaction } from "./types";

export interface DuplicateMatch {
  type: "exact" | "near" | "none";
  existing?: Transaction;
}

interface Candidate {
  id?: string;
  accountId: string;
  currency: string;
  amountMinor: number;
  localDate: string;
  source: TransactionSource;
}

export const WINDOW_DAYS = 3;

/** Classifies a candidate against the account's nearby transactions (research R3, R4). */
export class DuplicateMatcher {
  constructor(private readonly txns: Pick<TransactionStore, "findNear">) {}

  async findMatch(userId: string, candidate: ParsedTransaction & { id?: string }): Promise<DuplicateMatch> {
    const from = shiftDate(candidate.localDate, -WINDOW_DAYS);
    const to = shiftDate(candidate.localDate, WINDOW_DAYS);
    const nearby = await this.txns.findNear(userId, candidate.accountId, from, to);
    return this.classify(candidate, nearby);
  }

  /** Classifies against an already-loaded set (used by the import's preloaded range). */
  classify(candidate: Candidate, nearby: Transaction[]): DuplicateMatch {
    const same = nearby.filter(
      (t) =>
        t.id !== candidate.id &&
        t.accountId === candidate.accountId &&
        t.currency === candidate.currency &&
        t.amountMinor === candidate.amountMinor &&
        !t.sources.includes(candidate.source) &&
        !(candidate.id && t.declinedDuplicateIds.includes(candidate.id)),
    );
    // Exact: one side a statement row, the other an alert, same day.
    const exact = same.find(
      (t) => t.localDate === candidate.localDate && isStatementAlertPair(candidate.source, t.sources),
    );
    if (exact) return { type: "exact", existing: exact };
    const near = same.find((t) => dayGap(t.localDate, candidate.localDate) <= WINDOW_DAYS);
    if (near) return { type: "near", existing: near };
    return { type: "none" };
  }
}

function isStatementAlertPair(candidateSource: TransactionSource, existingSources: TransactionSource[]): boolean {
  const statementVsAlert =
    (candidateSource === "csv" && existingSources.includes("gmail")) ||
    (candidateSource === "gmail" && existingSources.includes("csv"));
  return statementVsAlert;
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dayGap(a: string, b: string): number {
  const ms = Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime());
  return Math.round(ms / (24 * 60 * 60 * 1000));
}
