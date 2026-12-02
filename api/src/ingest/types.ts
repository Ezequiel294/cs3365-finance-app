import type { Bank, Currency, Direction, TransactionKind, TransactionSource } from "@shared/types";

/** A kind rule from a CSV template (bank-formats.md §4). */
export interface KindRule {
  direction: Direction;
  pattern: RegExp;
  when?: "ownAccount" | "holderName";
  kind: TransactionKind;
}

export interface CsvTemplate {
  id: string;
  bank: Bank;
  layout: "table" | "sectioned";
  delimiter: string;
  header: string[];
  preamble?: { header: string[]; fields: { holderName: string; iban: string; currency: string; statementDate: string } };
  detailMarker?: string;
  columns: { date: string; ref: string; code?: string; description: string; debit: string; credit: string };
  merchant: "description" | "beforeLastSlash";
  currencySource: "account" | "preamble";
  totalRow?: { column: string; value: string };
  checksum: "totalRow" | "summaryTotalLine";
  kindRules: KindRule[];
}

export interface RawRow {
  fields: Record<string, string>;
  line: number;
}

export interface StatementMeta {
  holderName?: string;
  iban?: string;
  currency?: Currency;
  statementDate?: string;
}

export interface Checksum {
  expectedOutMinor: number;
  expectedInMinor: number;
  /** BAC's Total line also prints how many debits and credits there are (bank-formats.md §3). */
  expectedOutCount?: number;
  expectedInCount?: number;
}

export interface StatementData {
  meta: StatementMeta;
  rows: RawRow[];
  checksum?: Checksum;
  /** False when the detail header is missing or differs from the template's (bank-formats.md §5). */
  columnsOk?: boolean;
}

/** What a template produces before duplicate matching turns it into a Transaction. */
export interface ParsedTransaction {
  accountId: string;
  localDate: string;
  occurredAt?: string;
  direction: Direction;
  kind: TransactionKind;
  currency: Currency;
  amountMinor: number;
  merchantRaw: string;
  statementRef?: string;
  bankCode?: string;
  cardLast4?: string;
  source: TransactionSource;
  sourceRef: string;
  line?: number;
  /** Set by the Normalizer and the user's rule before the duplicate check (research R3). */
  merchantKey?: string;
  categoryId?: string;
  tagIds?: string[];
  categorizedBy?: "rule";
}
