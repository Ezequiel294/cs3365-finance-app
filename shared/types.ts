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

/** How long a budget's period is (003 data-model.md "Enumerations"). */
export type BudgetPeriod = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';

/** A custom range before its start, inside it, or after its end; derived, never stored. */
export type BudgetState = 'running' | 'upcoming' | 'ended';

export type WeekStart = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';
export const WEEK_STARTS: readonly WeekStart[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/** The PROFILE item (003 data-model.md UserSettings); MONDAY and CRC when never saved. */
export interface UserSettings {
  weekStart: WeekStart;
  /** The currency of combined estimates (005 data-model.md UserSettings.combinedCurrency). */
  combinedCurrency: Currency;
}

/** `GET /api/settings` (005 data-model.md "Derived records" SettingsView). */
export interface SettingsView extends UserSettings {
  /** The account currencies and every currency with a transaction, CRC then USD. */
  currencies: Currency[];
}

/**
 * The latest BCCR buy rate (005 data-model.md Latest exchange rate): colones per dollar as the
 * decimal text the BCCR published, the date it applies to, its source, and when it was obtained.
 */
export interface FxRate {
  rateText: string;
  rateDate: string;
  source: "BCCR buy rate";
  obtainedAt: string;
}

/** A limit in one currency over categories and/or tags (003 data-model.md Budget). */
export interface Budget {
  id: string;
  name: string;
  currency: Currency;
  /** In `currency`'s minor units, at least 1. */
  limitMinor: number;
  period: BudgetPeriod;
  /** Only for CUSTOM: the range, both days included. */
  startDate?: string;
  endDate?: string;
  /** Empty: any category, uncategorized spending included. */
  categoryIds: string[];
  /** Empty: no tag condition; otherwise any of them. */
  tagIds: string[];
  createdAt: string;
  version: number;
}

/** One budget's figures for its current period (003 research R6), derived at each read. */
export interface BudgetProgress {
  budget: Budget;
  state: BudgetState;
  periodStart: string;
  periodEnd: string;
  daysLeft: number;
  spentMinor: number;
  limitMinor: number;
  remainingMinor: number;
  overByMinor: number;
  /** round(spent × 100 ÷ limit), half away from zero, no bound either way. */
  percent: number;
  /** The even-pace amount for today: round(limit × elapsed days ÷ days in period). */
  expectedMinor: number;
  pace: Pace;
  /** |spent − expected|. */
  paceByMinor: number;
}

/** Spending against an even pace (003 data-model.md "Enumerations"); derived, never stored. */
export type Pace = 'on' | 'ahead' | 'under';

/** The details chart of one budget (003 research R7). */
export interface BurndownSeries {
  /** Every date of the period. */
  dates: string[];
  /** One value per date up to today. */
  cumulativeSpentMinor: number[];
  /** limit × day ÷ days in period, one per date. */
  paceMinor: number[];
  limitMinor: number;
}

/** What the Budgets page reads: every budget's progress and the header counts. */
export interface BudgetOverview {
  budgets: BudgetProgress[];
  onTrack: number;
  over: number;
}

/** The spending of one day, currency, category, and tag set (003 data-model.md SpendingSlice). */
export interface SpendingSlice {
  localDate: string;
  currency: Currency;
  /** Absent for uncategorized spending. */
  categoryId?: string;
  /** Sorted. */
  tagIds: string[];
  tagsetKey?: string;
  /** Expenses minus refunds; may be below zero. */
  spentMinor: number;
  count: number;
}

/** One month's money in and spending in one currency (004 data-model.md MonthTotal); zeros when no item. */
export interface MonthTotal {
  month: string;
  currency: Currency;
  incomeMinor: number;
  /** Expenses minus refunds; may be below zero. */
  expenseMinor: number;
  /** Counted transactions (expense, refund, income); decides "has data". */
  count: number;
}

/** GET /api/analytics/spending?from&to (004 contracts/api.md "Types", research R5). */
export interface SpendingSummary {
  /** One per month and currency in the range, oldest first, CRC before USD. */
  months: MonthTotal[];
  /** The month of the user's earliest transaction of any kind; null with none. */
  firstMonth: string | null;
  accountCurrencies: Currency[];
  /** Only when no month of the range has data: the latest earlier month that has. */
  latestEarlierMonth: string | null;
}

/** One category's spending in a month and currency (004 data-model.md CategoryShare). */
export interface CategoryShare {
  /** null: uncategorized, the month total minus its categories. */
  categoryId: string | null;
  name: string;
  expenseMinor: number;
  /** expense × 10,000 ÷ spent, half away from zero; absent when spent ≤ 0. */
  shareBps?: number;
}

/** GET /api/analytics/spending?month&currency&groupBy=category; rows unordered. */
export interface CategoryBreakdown {
  month: string;
  currency: Currency;
  spentMinor: number;
  rows: CategoryShare[];
}

/** One tag's spending in a month and currency (004 data-model.md TagTotal); tags overlap. */
export interface TagTotal {
  tagId: string;
  name: string;
  expenseMinor: number;
  /** Only when exactly one MONTHLY budget in the same currency targets this tag alone (research R6). */
  limitMinor?: number;
  budgetName?: string;
}

/** GET /api/analytics/spending?month&currency&groupBy=tag; rows unordered. */
export interface TagBreakdown {
  month: string;
  currency: Currency;
  rows: TagTotal[];
  /** The month's spending with no tag (the UNTAGGED item). */
  untaggedMinor: number;
}

/** GET /api/connections/gmail/emails (006 data-model.md HeldEmails): the alert emails held now. */
export interface HeldEmails {
  /** Objects under raw/<userId>/ whose LastModified is within the last 30 days. */
  count: number;
  /** The earliest of those LastModified times; absent when count is 0. */
  oldestReceivedAt?: string;
  /**
   * The user's UNPARSED# entries, the ones the purge deletes (006 T032). Always sent by the
   * API; read as 0 when absent.
   */
  entries?: number;
}

/** The outcome of deleting the held emails (006 data-model.md PurgeResult). */
export interface PurgeResult {
  /** Raw email objects from the last 30 days deleted (older ones go too, uncounted). */
  deleted: number;
  /** Objects and UNPARSED# entries that could not be deleted; null when they could not be counted. */
  left: number | null;
}

// 007 Investments and net worth (data-model.md). Money in USD cents, units in hundred-millionths
// (`quantityE8`), prices in millionths of a dollar (`priceMicros`), percentages in basis points.

export type AssetClass = 'SECURITY' | 'CRYPTO';
export type InvestmentType = 'DEPOSIT' | 'WITHDRAWAL' | 'BUY' | 'SELL';
export type CommissionSource = 'rule' | 'manual';

/** A flat amount plus a percentage (data-model.md Broker.fees). */
export interface Fee {
  flatCents: number;
  percentBps: number;
}

export interface FeeSchedule {
  deposit: Fee;
  withdrawal: Fee;
  buy: { security: Fee; crypto: Fee };
  sell: { security: Fee; crypto: Fee };
}

export interface Broker {
  id: string;
  name: string;
  fees: FeeSchedule;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** One deposit, buy, sell, or withdrawal (data-model.md InvestmentTransaction). */
export interface InvestmentTransaction {
  id: string;
  brokerId: string;
  type: InvestmentType;
  localDate: string;
  /** DEPOSIT (the amount sent) and WITHDRAWAL (the amount taken out) only. */
  amountCents?: number;
  /** BUY and SELL only. */
  ticker?: string;
  assetClass?: AssetClass;
  quantityE8?: number;
  grossCents?: number;
  commissionCents: number;
  commissionSource: CommissionSource;
  name?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** One holding per broker and ticker, written as a whole from a replay (research R3). */
export interface Holding {
  brokerId: string;
  ticker: string;
  assetClass: AssetClass;
  name?: string;
  quantityE8: number;
  costBasisCents: number;
  realizedGainCents: number;
  version: number;
}

/** The `MONTH#<yyyy-mm>#INV` sums (research R4); no realized gain. */
export interface InvestmentMonth {
  month: string;
  depositedCents: number;
  withdrawnCents: number;
  boughtCents: number;
  soldCents: number;
  commissionsCents: number;
}

export type PriceErrorCode = 'NOT_FOUND' | 'UNAVAILABLE' | 'UNSUPPORTED_CURRENCY';

/** The global `PRICE#<ticker>` / `LATEST` item (data-model.md Price); holds no user data. */
export interface StoredPrice {
  ticker: string;
  priceMicros?: number;
  nativePrice?: string;
  nativeCurrency?: string;
  fxRate?: string;
  instrumentType?: string;
  name?: string;
  provider?: string;
  marketTime?: string;
  retrievedAt?: string;
  lastAttemptAt?: string;
  lastError?: PriceErrorCode;
  ttl?: number;
}

/** A ticker looked up for the form (data-model.md Quote). */
export interface Quote {
  symbol: string;
  name?: string;
  instrumentType: string;
  assetClass: AssetClass;
  currency: string;
  priceMicros: number;
  marketTime: string;
  /** Its `retrievedAt` is over 15 minutes old: a lost refresh claim or the outage pause (R7). */
  stale: boolean;
  /** The age of a stale price, otherwise `null` (FR-017). */
  staleAgeMinutes: number | null;
}

/** One trade of a holding's replay, as its breakdown shows it (research R10). */
export interface HoldingStep {
  transactionId: string;
  localDate: string;
  type: 'BUY' | 'SELL';
  quantityE8: number;
  grossCents: number;
  commissionCents: number;
  commissionSource: CommissionSource;
  feeExplained?: string;
  costChangeCents: number;
  realizedGainCents?: number;
  quantityAfterE8: number;
  costBasisAfterCents: number;
}

export interface HoldingValue {
  holding: Holding;
  brokerName: string;
  price: { priceMicros: number; marketTime: string; retrievedAt: string } | null;
  marketValueCents: number | null;
  unrealizedGainCents: number | null;
  gainBps: number | null;
  shareBps: number | null;
  priceTime: string | null;
  stale: boolean;
  staleAgeMinutes: number | null;
  unpricedReason: PriceErrorCode | 'MISSING' | null;
  trades: HoldingStep[];
}

export interface CashBalance {
  brokerId: string;
  brokerName: string;
  balanceCents: number;
}

export interface Valuation {
  holdings: HoldingValue[];
  cash: CashBalance[];
  totalValueCents: number;
  totalCostBasisCents: number;
  unrealizedGainCents: number;
  gainBps: number;
  priceTime: string | null;
  /** `currency` names the quote's currency for UNSUPPORTED_CURRENCY (FR-019). */
  unpriced: { ticker: string; brokerId: string; reason: PriceErrorCode | 'MISSING'; currency?: string }[];
}

/** One holding in the selling estimate (data-model.md HoldingExit). */
export interface HoldingExit {
  ticker: string;
  marketValueCents: number;
  sellFeeCents: number;
  sellFeeExplained: string;
  netCents: number;
  unrealizedGainCents: number;
}

/** One broker in the selling estimate; `grossCents = netToBankCents + sellFeesCents + withdrawalFeeCents` (data-model.md BrokerExit). */
export interface BrokerExit {
  brokerId: string;
  brokerName: string;
  holdings: HoldingExit[];
  cashCents: number;
  grossCents: number;
  sellFeesCents: number;
  proceedsCents: number;
  withdrawalFeeCents: number;
  withdrawalFeeExplained: string;
  netToBankCents: number;
  negativeCash: boolean;
}

/** What selling everything today would bring to the bank (data-model.md Liquidation; 07-S05). */
export interface Liquidation {
  brokers: BrokerExit[];
  totalCents: number;
  priceTime: string | null;
  unpriced: Valuation['unpriced'];
}

/** What a record, correction, or removal returns (data-model.md InvestmentWriteResult). */
export interface InvestmentWriteResult {
  transaction: InvestmentTransaction;
  holding?: Holding | null;
  cashCents?: number;
}
