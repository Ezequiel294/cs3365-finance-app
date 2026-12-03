import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "../../src/errors";
import { TransactionService } from "../../src/services/transaction-service";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let service: TransactionService;
let claims: Set<string>;

beforeEach(() => {
  ref = new FakeReference();
  txns = new FakeTransactions();
  claims = new Set(["ROWFP#x", "MSG#y"]);
  ref.seed(USER, account({ id: "acc-1", transactionCount: 2 }));
  const store = { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); } };
  service = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "n" });
});

describe("TransactionService.delete (01-S10)", () => {
  it("deletes the transaction and decrements the account counter", async () => {
    txns.seed(USER, transaction({ id: "a", accountId: "acc-1", version: 1 }));
    await service.delete(USER, "a", 1);
    expect(await txns.get(USER, "a")).toBeUndefined();
    expect((await ref.getAccount(USER, "acc-1"))!.transactionCount).toBe(1);
  });

  it("clears possibleDuplicateOf on the partner it pointed at", async () => {
    txns.seed(
      USER,
      transaction({ id: "a", accountId: "acc-1", version: 1, possibleDuplicateOf: "b" }),
      transaction({ id: "b", accountId: "acc-1", version: 1, possibleDuplicateOf: "a", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-12-01#b" }),
    );
    await service.delete(USER, "a", 1);
    const partner = await txns.get(USER, "b");
    expect(partner?.possibleDuplicateOf).toBeUndefined();
    expect(partner?.reviewPK).toBeUndefined();
    expect(partner?.reviewSK).toBeUndefined();
  });

  it("leaves the ROWFP# and MSG# claims untouched (re-import does not bring it back)", async () => {
    txns.seed(USER, transaction({ id: "a", accountId: "acc-1", version: 1 }));
    await service.delete(USER, "a", 1);
    expect(claims.has("ROWFP#x")).toBe(true);
    expect(claims.has("MSG#y")).toBe(true);
  });

  it("refuses a stale version with ConflictError", async () => {
    txns.seed(USER, transaction({ id: "a", accountId: "acc-1", version: 3 }));
    await expect(service.delete(USER, "a", 1)).rejects.toBeInstanceOf(ConflictError);
    expect(await txns.get(USER, "a")).toBeTruthy();
  });

  it("answers an unknown transaction with NotFoundError", async () => {
    await expect(service.delete(USER, "missing", 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("TransactionService.delete — the flagged side of a pair (T155, FR-035, US8/AC3-5)", () => {
  it("clears the flag of a transaction whose possibleDuplicateOf is the deleted one", async () => {
    txns.seed(
      USER,
      transaction({ id: "old", accountId: "acc-1", version: 1 }),
      transaction({ id: "new", accountId: "acc-1", version: 1, possibleDuplicateOf: "old", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-12-01#new" }),
    );
    await service.delete(USER, "old", 1);
    const flagged = await txns.get(USER, "new");
    expect(flagged?.possibleDuplicateOf).toBeUndefined();
    expect(flagged?.reviewSK).toBeUndefined();
    expect(flagged?.version).toBe(2);
  });
});

describe("TransactionService.delete with rollups (research R7)", () => {
  it("subtracts a categorized, tagged transaction's contribution in the same write", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const aggs = new FakeAggregates();
    aggs.apply(aggs.addItems(USER, [
      { month: "2026-12", dimension: "CAT", dimensionId: "groceries", currency: "CRC", expenseMinor: 500000, incomeMinor: 0, count: 1 },
      { month: "2026-12", dimension: "TAG", dimensionId: "uni", currency: "CRC", expenseMinor: 500000, incomeMinor: 0, count: 1 },
    ]));
    let items: unknown[] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { items = i; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    txns.seed(USER, transaction({ id: "a", accountId: "acc-1", version: 1, categoryId: "groceries", categorizedBy: "user", tagIds: ["uni"] }));
    await svc.delete(USER, "a", 1);
    // TXN#, the account counter, CAT and TAG, (003) the spending slice, (004) the month total,
    // and (005) the currency count.
    expect(items).toHaveLength(7);
    expect(aggs.get(USER, "2026-12", "CAT", "groceries", "CRC")).toEqual({ expenseMinor: 0, incomeMinor: 0, count: 0 });
    expect(aggs.get(USER, "2026-12", "TAG", "uni", "CRC").count).toBe(0);
  });
});

// 003 T010: a delete subtracts the spending slice in the same write (S1.7).
describe("TransactionService.delete with spending slices (003 research R3)", () => {
  it("subtracts the transaction's slice in the same transactWrite", async () => {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { RollupPlanner } = await import("../../src/rollups/rollup-planner");
    const aggs = new FakeAggregates();
    let writes = 0;
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { writes += 1; txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const t = transaction({ id: "s", accountId: "acc-1", version: 1, tagIds: ["uni"] });
    txns.seed(USER, t);
    aggs.apply(aggs.addItems(USER, RollupPlanner.plan(undefined, t)));
    await svc.delete(USER, "s", 1);
    expect(writes).toBe(1);
    expect([...aggs.slices.values()].map((s) => [s.spentMinor, s.count])).toEqual([[0, 0]]);
  });
});

// 004 T009: a delete subtracts the month total in the same transactWrite (research R1, SC-003).
import { FakeAggregates } from "../helpers/fake-aggregates";
import { monthInvariant } from "../helpers/month-invariant";
import { RollupPlanner } from "../../src/rollups/rollup-planner";

describe("TransactionService.delete with month totals (004 research R1)", () => {
  it("subtracts the TOTAL item in the same write and keeps every TOTAL equal to its transactions", async () => {
    const aggs = new FakeAggregates();
    const writes: unknown[][] = [];
    const svc = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store: { async transactWrite(i: unknown[]) { writes.push(i); txns.apply(i); ref.apply(i); aggs.apply(i); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    const a = transaction({ id: "a", accountId: "acc-1", localDate: "2026-11-10", amountMinor: 5000, version: 1 });
    const b = transaction({ id: "b", accountId: "acc-1", localDate: "2026-11-12", amountMinor: 7000, kind: "income", direction: "in", version: 1 });
    txns.seed(USER, a, b);
    aggs.apply(aggs.addItems(USER, RollupPlanner.plan(undefined, [a, b])));
    await svc.delete(USER, "a", 1);
    expect((writes[0] as Array<{ delta?: { dimension: string } }>).some((i) => i.delta?.dimension === "TOTAL")).toBe(true);
    expect(aggs.month(USER, "2026-11", "TOTAL", "CRC")).toEqual({ expenseMinor: 0, incomeMinor: 7000, count: 1 });
    const { actual, expected } = monthInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
  });
});

// 005 T019: a delete moves its CURRENCY count in the same write (research R7).
import { currencyInvariant } from "../helpers/currency-invariant";
import { FakeAggregates as CurrencyAggregates } from "../helpers/fake-aggregates";

describe("TransactionService.delete with currency counts (005 research R7)", () => {
  it("subtracts 1 from CURRENCY#<currency> in the same write, a transfer included", async () => {
    const aggs = new CurrencyAggregates();
    const writes: unknown[][] = [];
    const svc = new TransactionService({
      reference: ref, transactions: txns, aggregates: aggs,
      store: { async transactWrite(i: unknown[]) { writes.push(i); txns.apply(i); ref.apply(i); aggs.apply(i); } },
      clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" },
    });
    txns.seed(USER, transaction({ id: "usd-transfer", currency: "USD", kind: "transfer", amountMinor: 5000, version: 1 }), transaction({ id: "crc", currency: "CRC", version: 1 }));
    aggs.currencies.set(`${USER}|CURRENCY#USD`, 1);
    aggs.currencies.set(`${USER}|CURRENCY#CRC`, 1);
    await svc.delete(USER, "usd-transfer", 1);
    expect(writes).toHaveLength(1);
    expect((writes[0] as Array<{ delta?: { dimension: string } }>).filter((w) => w.delta?.dimension === "CURRENCY")).toHaveLength(1);
    const { actual, expected } = currencyInvariant([...txns.items.get(USER)!.values()], aggs, USER);
    expect(actual).toEqual(expected);
    expect(actual).toEqual({ CRC: 1, USD: 0 });
  });
});
