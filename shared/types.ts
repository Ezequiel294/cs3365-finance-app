/** Types shared by the Next.js app and the API (data-model.md). */
export type Bank = 'BAC' | 'BN';
export type Currency = 'CRC' | 'USD';

export const BANKS: readonly Bank[] = ['BAC', 'BN'];
export const CURRENCIES: readonly Currency[] = ['CRC', 'USD'];
export const BANK_NAMES: Record<Bank, string> = { BAC: 'BAC Credomatic', BN: 'Banco Nacional' };

export interface Account {
  id: string;
  name: string;
  bank: Bank;
  currency: Currency;
  iban?: string;
  cardLast4s: string[];
  /** Locks bank and currency while above 0 (research R6). */
  transactionCount: number;
  version: number;
}

export type Direction = 'out' | 'in';
export type TransactionKind =
  | 'purchase'
  | 'refund'
  | 'income'
  | 'sinpe_sent'
  | 'sinpe_received'
  | 'payment_sent'
  | 'transfer'
  | 'card_payment';
export type Flow = 'expense' | 'refund' | 'income' | 'excluded';
export type TransactionSource = 'manual' | 'csv' | 'gmail';
/** How a transaction got its category; absent while it has none (data-model.md CategorizedBy). */
export type CategorizedBy = 'user' | 'rule';

/** Which claim backs each source (data-model.md Transaction.sourceRefs). */
export interface SourceRefs {
  csv?: string;
  gmail?: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  localDate: string;
  occurredAt?: string;
  direction: Direction;
  kind: TransactionKind;
  currency: Currency;
  amountMinor: number;
  merchantRaw?: string;
  statementRef?: string;
  sources: TransactionSource[];
  sourceRefs: SourceRefs;
  possibleDuplicateOf?: string;
  reviewPK?: string;
  reviewSK?: string;
  declinedDuplicateIds: string[];
  userSetFields: string[];
  createdAt: string;
  version: number;
  /** Built-in or the user's category; once set it can change but not be removed (FR-007). */
  categoryId?: string;
  /** The user's tags, at most 20. Absent on items saved before 002, read as []. */
  tagIds?: string[];
  categorizedBy?: CategorizedBy;
  /** Normalized merchant (research R4); absent when the merchant text normalizes to nothing. */
  merchantKey?: string;
  /** Sparse `uncategorized` index keys, present while it waits for a category (research R2). */
  uncatPK?: string;
  uncatSK?: string;
}

export interface TransactionList {
  transactions: Transaction[];
  latestMonthWithData: string | null;
}

export type ImportStatus = 'UPLOADING' | 'PROCESSING' | 'DONE' | 'FAILED';

export interface ChecksumResult {
  expectedOutMinor: number;
  expectedInMinor: number;
  actualOutMinor: number;
  actualInMinor: number;
  /** BAC only: the Total line's counts and the imported rows' counts (data-model.md). */
  expectedOutCount?: number;
  expectedInCount?: number;
  actualOutCount?: number;
  actualInCount?: number;
  ok: boolean;
}

export interface ImportRowError {
  line: number;
  reason: string;
}

/** One statement import into one account (data-model.md Import job). */
export interface ImportJob {
  id: string;
  accountId: string;
  fileHash: string;
  fileName: string;
  status: ImportStatus;
  failureReason?: string;
  templateId?: string;
  statementIban?: string;
  statementDate?: string;
  holderName?: string;
  imported: number;
  transfers: number;
  merged: number;
  skipped: number;
  checksum?: ChecksumResult;
  rowErrors: ImportRowError[];
  /** Time of the last status change (data-model.md). */
  updatedAt?: string;
}

/** Built-in (seeded at deploy, read-only) or the user's own (data-model.md Category.scope). */
export type CatalogScope = 'global' | 'user';

/** A name a transaction is filed under (data-model.md Category). */
export interface Category {
  id: string;
  name: string;
  scope: CatalogScope;
}

/** A name for an area of spending across categories; always the user's own (data-model.md Tag). */
export interface Tag {
  id: string;
  name: string;
  scope: 'user';
}

/** What every category and tag picker offers (contracts/api.md, FR-004). */
export interface Catalog {
  categories: Category[];
  tags: Tag[];
}

/** What the user decided for one merchant (data-model.md Rule); one per merchant per user. */
export interface Rule {
  merchantKey: string;
  categoryId?: string;
  tagIds: string[];
  /** Applied to statement rows and alerts only (FR-020). */
  kind?: TransactionKind;
  updatedAt: string;
}
