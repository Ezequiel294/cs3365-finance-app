import { fee, feeFor } from "@shared/fees";
import { FUTURE_DATE_MESSAGE, assetClassFixedMessage } from "@shared/investments";
import type { InvestmentChanges, NewInvestmentTransaction } from "@shared/schemas/investment";
import type { Holding, InvestmentMonth, InvestmentTransaction, InvestmentWriteResult } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { HoldingCalculator } from "../investments/holding-calculator";
import { logger as defaultLogger, type AppLogger } from "../logger";
import type { HoldingStore } from "../repositories/aggregate-repository";
import { isConditionFailure, type TransactItem } from "../repositories/dynamo-store";
import type { InvestmentTxStore } from "../repositories/investment-tx-repository";
import type { BrokerStore } from "../repositories/reference-repository";

export interface InvestmentServiceDeps {
  brokers: Pick<BrokerStore, "getBroker">;
  investments: InvestmentTxStore;
  holdings: HoldingStore;
  writer: { transactWrite(items: TransactItem[]): Promise<void> };
  clock: Clock;
  newId?: () => string;
  logger?: AppLogger;
}

const MESSAGES = {
  broker: "This broker no longer exists. Reload the page.",
  gone: "This transaction no longer exists. Reload the page.",
  changed: "This transaction changed since you opened it. Reload and try again.",
  notForType: "This field does not apply to this type of transaction.",
};

/** The fields a correction may change, per type (contracts/api.md InvestmentChanges). */
const EDITABLE: Record<InvestmentTransaction["type"], (keyof InvestmentChanges)[]> = {
  BUY: ["localDate", "quantityE8", "grossCents", "commissionCents"],
  SELL: ["localDate", "quantityE8", "grossCents", "commissionCents"],
  DEPOSIT: ["localDate", "amountCents", "commissionCents"],
  WITHDRAWAL: ["localDate", "amountCents", "commissionCents"],
};

function monthMinus(a: InvestmentMonth, b: InvestmentMonth): InvestmentMonth {
  return {
    month: a.month,
    depositedCents: a.depositedCents - b.depositedCents,
    withdrawnCents: a.withdrawnCents - b.withdrawnCents,
    boughtCents: a.boughtCents - b.boughtCents,
    soldCents: a.soldCents - b.soldCents,
    commissionsCents: a.commissionsCents - b.commissionsCents,
  };
}

function negate(m: InvestmentMonth): InvestmentMonth {
  return monthMinus({ month: m.month, depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 }, m);
}

/** What a type's fee is a percentage of: the gross of a trade, the amount of a deposit or withdrawal. */
const feeBase = (tx: InvestmentTransaction) => (tx.type === "BUY" || tx.type === "SELL" ? (tx.grossCents ?? 0) : (tx.amountCents ?? 0));

const isZero = (m: InvestmentMonth) => !m.depositedCents && !m.withdrawnCents && !m.boughtCents && !m.soldCents && !m.commissionsCents;

/**
 * Records, corrects, and lists investment transactions (class diagram §10a). Every write that
 * touches a buy or a sell replays the holding from its trades and writes it whole, with a
 * version condition, in one TransactWriteItems with the transaction, the cash delta, and the
 * month deltas (research R3, R4). It writes only investment items (R16) and never asks for a
 * price, so it works while the price source is down (FR-011). Logs carry the id and type only.
 */
export class InvestmentService {
  private readonly newId: () => string;
  private readonly logger: AppLogger;

  constructor(private readonly deps: InvestmentServiceDeps) {
    this.newId = deps.newId ?? ulid;
    this.logger = deps.logger ?? defaultLogger;
  }

  async list(userId: string): Promise<InvestmentTransaction[]> {
    return this.deps.investments.listAll(userId);
  }

  async record(userId: string, input: NewInvestmentTransaction): Promise<InvestmentWriteResult> {
    const broker = await this.deps.brokers.getBroker(userId, input.brokerId);
    if (!broker) throw new NotFoundError(MESSAGES.broker);
    this.assertDate(input.localDate);
    const at = this.deps.clock.now().toISOString();
    const typed = input.commissionCents !== undefined;
    const tx: InvestmentTransaction = {
      id: this.newId(),
      brokerId: input.brokerId,
      type: input.type,
      localDate: input.localDate,
      ...(input.type === "DEPOSIT" || input.type === "WITHDRAWAL" ? { amountCents: input.amountCents } : { ticker: input.ticker, quantityE8: input.quantityE8, grossCents: input.grossCents }),
      ...(input.type === "BUY" ? { assetClass: input.assetClass, ...(input.name ? { name: input.name } : {}) } : {}),
      commissionCents: typed ? input.commissionCents! : 0,
      commissionSource: typed ? "manual" : "rule",
      createdAt: at,
      updatedAt: at,
      version: 1,
    };
    const result = await this.withRetry(async () => {
      // The transaction's item is built last, once its fee and asset class are settled.
      const items: TransactItem[] = [];
      let holding: Holding | null | undefined;
      if (tx.type === "BUY" || tx.type === "SELL") {
        const current = await this.deps.holdings.getHolding(userId, tx.brokerId, tx.ticker!);
        if (tx.type === "BUY" && current && current.assetClass !== tx.assetClass) {
          throw new ValidationError(assetClassFixedMessage(tx.ticker!, broker.name, current.assetClass), { assetClass: assetClassFixedMessage(tx.ticker!, broker.name, current.assetClass) });
        }
        if (tx.type === "SELL") {
          if (current) tx.assetClass = current.assetClass;
          else delete tx.assetClass;
        }
        // An omitted fee is the broker's fee for the type and asset class (research R5).
        if (!typed) tx.commissionCents = fee(feeFor(broker.fees, tx.type, tx.assetClass), feeBase(tx));
        const trades = await this.deps.investments.listTrades(userId, tx.brokerId, tx.ticker!);
        holding = this.replayed(trades.concat(tx), tx, current);
        items.push(this.holdingWrite(userId, holding, current));
      } else if (!typed) {
        tx.commissionCents = fee(feeFor(broker.fees, tx.type, undefined), feeBase(tx));
      }
      items.unshift(this.deps.investments.putItem(userId, tx));
      items.push(this.deps.holdings.cashDelta(userId, tx.brokerId, HoldingCalculator.cashDelta(tx)));
      items.push(this.deps.holdings.investMonthDelta(userId, HoldingCalculator.monthDelta(tx)));
      await this.deps.writer.transactWrite(items);
      if (holding !== undefined) return { transaction: tx, holding };
      // What is now in cash at the broker, for the deposit and withdrawal toasts (FR-030).
      return { transaction: tx, cashCents: await this.deps.holdings.getCashBalance(userId, tx.brokerId) };
    });
    this.logger.info("investment recorded", { transactionId: tx.id, type: tx.type });
    return result;
  }

  async correct(userId: string, id: string, changes: InvestmentChanges): Promise<InvestmentWriteResult> {
    const result = await this.withRetry(async () => {
      const before = await this.deps.investments.get(userId, id);
      if (!before) throw new NotFoundError(MESSAGES.gone);
      if (before.version !== changes.version) throw new ConflictError(MESSAGES.changed);
      const wrong = (Object.keys(changes) as (keyof InvestmentChanges)[]).filter((k) => k !== "version" && changes[k] !== undefined && !EDITABLE[before.type].includes(k));
      if (wrong.length) throw new ValidationError("Check the highlighted fields.", Object.fromEntries(wrong.map((k) => [k, MESSAGES.notForType])));
      if (changes.localDate !== undefined) this.assertDate(changes.localDate);
      const typed = changes.commissionCents !== undefined;
      const broker = await this.deps.brokers.getBroker(userId, before.brokerId);
      if (!broker) throw new NotFoundError(MESSAGES.broker);
      const after: InvestmentTransaction = {
        ...before,
        ...(changes.localDate !== undefined ? { localDate: changes.localDate } : {}),
        ...(changes.quantityE8 !== undefined ? { quantityE8: changes.quantityE8 } : {}),
        ...(changes.grossCents !== undefined ? { grossCents: changes.grossCents } : {}),
        ...(changes.amountCents !== undefined ? { amountCents: changes.amountCents } : {}),
        ...(typed ? { commissionCents: changes.commissionCents!, commissionSource: "manual" as const } : {}),
        updatedAt: this.deps.clock.now().toISOString(),
        version: before.version + 1,
      };
      // Clarification Q2: a suggested fee whose amount changed is suggested again from the
      // broker's current fees; an unchanged amount, or a typed fee, keeps the stored one (R5).
      if (!typed && before.commissionSource === "rule" && feeBase(after) !== feeBase(before)) after.commissionCents = fee(feeFor(broker.fees, after.type, after.assetClass), feeBase(after));
      const items: TransactItem[] = after.localDate === before.localDate ? [this.deps.investments.updateItem(userId, after, before.version)] : this.deps.investments.moveItems(userId, before, after, before.version);
      let holding: Holding | null | undefined;
      if (before.type === "BUY" || before.type === "SELL") {
        const current = await this.deps.holdings.getHolding(userId, before.brokerId, before.ticker!);
        const trades = await this.deps.investments.listTrades(userId, before.brokerId, before.ticker!);
        holding = this.replayed(trades.map((t) => (t.id === id ? after : t)), after, current);
        items.push(this.holdingWrite(userId, holding, current));
      }
      items.push(...this.deltaItems(userId, before, after));
      await this.deps.writer.transactWrite(items);
      return { transaction: after, ...(holding !== undefined ? { holding } : {}) };
    });
    this.logger.info("investment corrected", { transactionId: id, type: result.transaction.type });
    return result;
  }

  /**
   * Removes a transaction (07-S07, research R9): a buy or sell is dropped and its holding
   * replayed without it (deleted when no trade is left), refused when a later sale would then
   * be larger than the units on its date; a deposit or withdrawal only reverses its deltas.
   */
  async remove(userId: string, id: string, version: number): Promise<InvestmentWriteResult> {
    const result = await this.withRetry(async () => {
      const before = await this.deps.investments.get(userId, id);
      if (!before) throw new NotFoundError(MESSAGES.gone);
      if (before.version !== version) throw new ConflictError(MESSAGES.changed);
      const items: TransactItem[] = [this.deps.investments.deleteItem(userId, before, before.version)];
      let holding: Holding | null | undefined;
      if (before.type === "BUY" || before.type === "SELL") {
        const current = await this.deps.holdings.getHolding(userId, before.brokerId, before.ticker!);
        const trades = await this.deps.investments.listTrades(userId, before.brokerId, before.ticker!);
        holding = this.replayed(trades.filter((t) => t.id !== id), before, current);
        if (holding || current) items.push(this.holdingWrite(userId, holding, current));
      }
      items.push(this.deps.holdings.cashDelta(userId, before.brokerId, -HoldingCalculator.cashDelta(before)));
      items.push(this.deps.holdings.investMonthDelta(userId, negate(HoldingCalculator.monthDelta(before))));
      await this.deps.writer.transactWrite(items);
      return { transaction: before, ...(holding !== undefined ? { holding } : {}) };
    });
    this.logger.info("investment removed", { transactionId: id, type: result.transaction.type });
    return result;
  }

  /**
   * The investment sums of the last `months` months, ending with the current Costa Rica month,
   * oldest first; a month without activity is zeros (07-S04, research R4).
   */
  async monthlyFlows(userId: string, months: number): Promise<InvestmentMonth[]> {
    const [y, m] = this.deps.clock.today().substring(0, 7).split("-").map(Number);
    const keys = Array.from({ length: months }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    });
    const found = new Map((await this.deps.holdings.getInvestmentMonths(userId, keys)).map((r) => [r.month, r]));
    return keys.map((month) => found.get(month) ?? { month, depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 });
  }

  /** The cash difference and the month differences between two versions of a transaction. */
  private deltaItems(userId: string, before: InvestmentTransaction, after: InvestmentTransaction): TransactItem[] {
    const items: TransactItem[] = [];
    const cash = HoldingCalculator.cashDelta(after) - HoldingCalculator.cashDelta(before);
    if (cash) items.push(this.deps.holdings.cashDelta(userId, after.brokerId, cash));
    const old = HoldingCalculator.monthDelta(before);
    const next = HoldingCalculator.monthDelta(after);
    if (old.month === next.month) {
      const diff = monthMinus(next, old);
      if (!isZero(diff)) items.push(this.deps.holdings.investMonthDelta(userId, diff));
    } else {
      items.push(this.deps.holdings.investMonthDelta(userId, negate(old)), this.deps.holdings.investMonthDelta(userId, next));
    }
    return items;
  }

  private replayed(trades: InvestmentTransaction[], tx: InvestmentTransaction, current: Holding | undefined): Holding | null {
    const { holding } = HoldingCalculator.replay(trades, { brokerId: tx.brokerId, ticker: tx.ticker! });
    return holding ? { ...holding, version: (current?.version ?? 0) + 1 } : null;
  }

  private holdingWrite(userId: string, holding: Holding | null, current: Holding | undefined): TransactItem {
    if (holding) return this.deps.holdings.holdingItem(userId, holding, current?.version ?? null);
    return this.deps.holdings.deleteHoldingItem(userId, current!.brokerId, current!.ticker, current!.version);
  }

  private assertDate(localDate: string): void {
    if (localDate > this.deps.clock.today()) throw new ValidationError(FUTURE_DATE_MESSAGE, { localDate: FUTURE_DATE_MESSAGE });
  }

  /** A write whose condition failed is read and replayed once more; a second failure is 409 (R3). */
  private async withRetry<T>(attempt: () => Promise<T>): Promise<T> {
    try {
      return await attempt();
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
    }
    try {
      return await attempt();
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError(MESSAGES.changed);
      throw e;
    }
  }
}
