import type { Broker, Holding, InvestmentMonth, InvestmentTransaction } from "@shared/types";

/** One write the service asks for; the fake applies a list of them all or none, like TransactWriteItems. */
export type FakeOp =
  | { op: "putTx"; userId: string; tx: InvestmentTransaction }
  | { op: "updateTx"; userId: string; tx: InvestmentTransaction; expected: number }
  | { op: "deleteTx"; userId: string; tx: InvestmentTransaction; expected: number }
  | { op: "putHolding"; userId: string; holding: Holding; expected: number | null }
  | { op: "deleteHolding"; userId: string; brokerId: string; ticker: string; expected: number }
  | { op: "cash"; userId: string; brokerId: string; cents: number }
  | { op: "month"; userId: string; delta: InvestmentMonth };

const MONTH_FIELDS = ["depositedCents", "withdrawnCents", "boughtCents", "soldCents", "commissionsCents"] as const;

/**
 * In-memory stand-in for the investment repositories (InvestmentTxRepository, the holding, cash,
 * and month items of AggregateRepository, the brokers of ReferenceRepository) and the store's
 * `transactWrite`, with the same conditions: a version mismatch cancels the whole write.
 */
export class FakeInvestmentDb {
  readonly txs = new Map<string, InvestmentTransaction>();
  readonly holdings = new Map<string, Holding>();
  readonly cash = new Map<string, number>();
  readonly months = new Map<string, InvestmentMonth>();
  readonly brokers = new Map<string, Broker>();
  /** Every accepted write, in order. */
  readonly writes: FakeOp[][] = [];
  /** Called before each write is checked, so a test can land a concurrent change first. */
  beforeWrite?: (attempt: number) => void;
  private attempts = 0;
  /** How many times transactWrite was called. */
  get writeCalls() {
    return this.attempts;
  }

  private k(userId: string, ...parts: string[]) {
    return [userId, ...parts].join("|");
  }

  // Brokers (ReferenceRepository).
  async listBrokers(userId: string) {
    return [...this.brokers.entries()].filter(([k]) => k.startsWith(`${userId}|`)).map(([, b]) => structuredClone(b)).sort((a, b) => a.name.localeCompare(b.name));
  }
  async getBroker(userId: string, id: string) {
    const b = this.brokers.get(this.k(userId, id));
    return b ? structuredClone(b) : undefined;
  }
  async putBroker(userId: string, broker: Broker) {
    if (this.brokers.has(this.k(userId, broker.id))) throw Object.assign(new Error("exists"), { name: "ConditionalCheckFailedException" });
    this.brokers.set(this.k(userId, broker.id), structuredClone(broker));
  }
  async updateBroker(userId: string, broker: Broker, expectedVersion: number) {
    const current = this.brokers.get(this.k(userId, broker.id));
    if (!current || current.version !== expectedVersion) {
      const { ConflictError } = await import("../../src/errors");
      throw new ConflictError("This broker changed since you opened it. Reload and try again.");
    }
    this.brokers.set(this.k(userId, broker.id), structuredClone(broker));
  }
  seedBroker(userId: string, broker: Broker) {
    this.brokers.set(this.k(userId, broker.id), structuredClone(broker));
  }

  // Investment transactions (InvestmentTxRepository).
  private userTxs(userId: string) {
    return [...this.txs.entries()].filter(([k]) => k.startsWith(`${userId}|`)).map(([, t]) => structuredClone(t));
  }
  async listTrades(userId: string, brokerId: string, ticker: string) {
    return this.userTxs(userId).filter((t) => t.brokerId === brokerId && t.ticker === ticker);
  }
  async listAll(userId: string) {
    return this.userTxs(userId).sort((a, b) => (a.localDate === b.localDate ? b.id.localeCompare(a.id) : b.localDate.localeCompare(a.localDate)));
  }
  async get(userId: string, id: string) {
    return this.userTxs(userId).find((t) => t.id === id);
  }
  putItem(userId: string, tx: InvestmentTransaction): FakeOp {
    return { op: "putTx", userId, tx: structuredClone(tx) };
  }
  updateItem(userId: string, tx: InvestmentTransaction, expected: number): FakeOp {
    return { op: "updateTx", userId, tx: structuredClone(tx), expected };
  }
  deleteItem(userId: string, tx: InvestmentTransaction, expected: number): FakeOp {
    return { op: "deleteTx", userId, tx: structuredClone(tx), expected };
  }
  moveItems(userId: string, before: InvestmentTransaction, after: InvestmentTransaction, expected: number): FakeOp[] {
    return [this.deleteItem(userId, before, expected), this.putItem(userId, after)];
  }

  // Holdings, cash, and months (AggregateRepository).
  async getHolding(userId: string, brokerId: string, ticker: string) {
    const h = this.holdings.get(this.k(userId, brokerId, ticker));
    return h ? structuredClone(h) : undefined;
  }
  async getHoldings(userId: string) {
    return [...this.holdings.entries()].filter(([k]) => k.startsWith(`${userId}|`)).map(([, h]) => structuredClone(h));
  }
  async getCash(userId: string) {
    return [...this.cash.entries()].filter(([k]) => k.startsWith(`${userId}|`)).map(([k, balanceCents]) => ({ brokerId: k.split("|")[1], balanceCents }));
  }
  async getCashBalance(userId: string, brokerId: string) {
    return this.cash.get(this.k(userId, brokerId)) ?? 0;
  }
  async getInvestmentMonths(userId: string, months: string[]) {
    return months.flatMap((m) => {
      const item = this.months.get(this.k(userId, m));
      return item ? [structuredClone(item)] : [];
    });
  }
  holdingItem(userId: string, holding: Holding, expected: number | null): FakeOp {
    return { op: "putHolding", userId, holding: structuredClone(holding), expected };
  }
  deleteHoldingItem(userId: string, brokerId: string, ticker: string, expected: number): FakeOp {
    return { op: "deleteHolding", userId, brokerId, ticker, expected };
  }
  cashDelta(userId: string, brokerId: string, cents: number): FakeOp {
    return { op: "cash", userId, brokerId, cents };
  }
  investMonthDelta(userId: string, delta: InvestmentMonth): FakeOp {
    return { op: "month", userId, delta: { ...delta } };
  }

  /** The store's TransactWriteItems: every condition is checked before anything is applied. */
  async transactWrite(items: unknown[]) {
    this.attempts += 1;
    this.beforeWrite?.(this.attempts);
    const ops = items as FakeOp[];
    const keys = new Set<string>();
    const cancel = () => Object.assign(new Error("Transaction cancelled"), { name: "TransactionCanceledException" });
    for (const o of ops) {
      const key =
        o.op === "putTx" || o.op === "updateTx" || o.op === "deleteTx"
          ? `tx|${o.userId}|${o.tx.localDate}|${o.tx.id}`
          : o.op === "putHolding"
            ? `h|${o.userId}|${o.holding.brokerId}|${o.holding.ticker}`
            : o.op === "deleteHolding"
              ? `h|${o.userId}|${o.brokerId}|${o.ticker}`
              : o.op === "cash"
                ? `c|${o.userId}|${o.brokerId}`
                : `m|${o.userId}|${o.delta.month}`;
      if (keys.has(key)) throw Object.assign(new Error("Two operations on one item"), { name: "ValidationException" });
      keys.add(key);
      if (o.op === "putTx") {
        const current = this.txs.get(this.k(o.userId, o.tx.id));
        if (current && current.localDate === o.tx.localDate) throw cancel();
      } else if (o.op === "updateTx" || o.op === "deleteTx") {
        const current = this.txs.get(this.k(o.userId, o.tx.id));
        if (!current || current.localDate !== o.tx.localDate || current.version !== o.expected) throw cancel();
      } else if (o.op === "putHolding") {
        const current = this.holdings.get(this.k(o.userId, o.holding.brokerId, o.holding.ticker));
        if (o.expected === null ? current !== undefined : current?.version !== o.expected) throw cancel();
      } else if (o.op === "deleteHolding") {
        const current = this.holdings.get(this.k(o.userId, o.brokerId, o.ticker));
        if (current?.version !== o.expected) throw cancel();
      }
    }
    for (const o of ops) {
      if (o.op === "deleteTx") this.txs.delete(this.k(o.userId, o.tx.id));
    }
    for (const o of ops) {
      if (o.op === "putTx" || o.op === "updateTx") this.txs.set(this.k(o.userId, o.tx.id), structuredClone(o.tx));
      else if (o.op === "putHolding") this.holdings.set(this.k(o.userId, o.holding.brokerId, o.holding.ticker), structuredClone(o.holding));
      else if (o.op === "deleteHolding") this.holdings.delete(this.k(o.userId, o.brokerId, o.ticker));
      else if (o.op === "cash") this.cash.set(this.k(o.userId, o.brokerId), (this.cash.get(this.k(o.userId, o.brokerId)) ?? 0) + o.cents);
      else if (o.op === "month") {
        const key = this.k(o.userId, o.delta.month);
        const current = this.months.get(key) ?? { month: o.delta.month, depositedCents: 0, withdrawnCents: 0, boughtCents: 0, soldCents: 0, commissionsCents: 0 };
        for (const f of MONTH_FIELDS) current[f] += o.delta[f];
        this.months.set(key, current);
      }
    }
    this.writes.push(ops);
  }
}

const zero = { flatCents: 0, percentBps: 0 };
export const ZERO_FEES = { deposit: zero, withdrawal: zero, buy: { security: zero, crypto: zero }, sell: { security: zero, crypto: zero } };

/** A broker as BrokerService stores it. */
export function broker(id: string, name: string, fees = ZERO_FEES): Broker {
  return { id, name, fees: structuredClone(fees), createdAt: "2026-12-01T18:00:00.000Z", updatedAt: "2026-12-01T18:00:00.000Z", version: 1 };
}
