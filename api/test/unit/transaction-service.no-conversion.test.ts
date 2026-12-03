import type { Transaction } from "@shared/types";
import { beforeEach, describe, expect, it } from "vitest";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

/**
 * 05-S01 S1.2, FR-002, SC-001: no write converts an amount. After every write path of
 * TransactionService, each stored transaction keeps the `amountMinor` and `currency` it was
 * recorded with, and no stored transaction carries a converted amount or a rate.
 */
const USER = "user-005";
let ref: FakeReference;
let txns: FakeTransactions;
let aggs: FakeAggregates;
let service: TransactionService;
let ids: string[];

/** 001's attributes that match /usd|fx|rate/i and are not a converted amount or a rate. */
const ALLOWED = new Set(["createdAt", "updatedAt", "categorizedBy"]);

function stored(): Transaction[] {
  return [...(txns.items.get(USER)?.values() ?? [])];
}

function expectNoConversion(recorded: Record<string, { amountMinor: number; currency: string }>) {
  for (const t of stored()) {
    expect(recorded[t.id], t.id).toBeDefined();
    expect({ amountMinor: t.amountMinor, currency: t.currency }, t.id).toEqual(recorded[t.id]);
    const suspicious = Object.keys(t).filter((k) => /usd|fx|rate/i.test(k) && !ALLOWED.has(k));
    expect(suspicious, t.id).toEqual([]);
  }
}

beforeEach(() => {
  ids = ["crc-1", "usd-1", "crc-2", "usd-2"];
  ref = new FakeReference();
  ref.seed(USER, account({ id: "bac-crc", currency: "CRC" }), account({ id: "bac-usd", currency: "USD" }));
  ref.seedCategories("GLOBAL", { id: "groceries", name: "Groceries", scope: "global" }, { id: "eating-out", name: "Eating out", scope: "global" });
  ref.seedTags(USER, { id: "trip", name: "Trip", scope: "user" });
  txns = new FakeTransactions();
  aggs = new FakeAggregates();
  const store = { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); aggs.apply(items); } };
  service = new TransactionService({ reference: ref, transactions: txns, store, aggregates: aggs, clock: { now: () => new Date("2026-12-02T18:00:00Z"), today: () => "2026-12-02" }, newId: () => ids.shift()! });
});

describe("no write converts an amount (05-S01 S1.2, FR-002, SC-001)", () => {
  it("keeps the amount and currency of a colones and a dollar transaction through create, update, merge, filing, and delete", async () => {
    const crc = await service.create(USER, { accountId: "bac-crc", localDate: "2026-10-14", direction: "out", currency: "CRC", amountMinor: 1400000, merchantRaw: "AUTOMERCADO" });
    const usd = await service.create(USER, { accountId: "bac-crc", localDate: "2026-10-14", direction: "out", currency: "USD", amountMinor: 4000, merchantRaw: "AMAZON" });
    const recorded: Record<string, { amountMinor: number; currency: string }> = { [crc.id]: { amountMinor: 1400000, currency: "CRC" }, [usd.id]: { amountMinor: 4000, currency: "USD" } };
    expectNoConversion(recorded);

    // Filed, refiled, tagged, and its type changed.
    await service.update(USER, crc.id, { categoryId: "groceries" }, "user");
    await service.update(USER, crc.id, { categoryId: "eating-out", tagIds: ["trip"] }, "user");
    await service.update(USER, usd.id, { kind: "transfer" }, "user");
    await service.update(USER, usd.id, { kind: "purchase", categoryId: "groceries" }, "user");
    expectNoConversion(recorded);

    // A rule files the waiting ones.
    txns.seed(USER, transaction({ id: "wait-usd", accountId: "bac-usd", currency: "USD", amountMinor: 1200, merchantRaw: "UBER", merchantKey: "uber", uncatPK: `USER#${USER}`, uncatSK: "2026-10-15#wait-usd", localDate: "2026-10-15" }));
    recorded["wait-usd"] = { amountMinor: 1200, currency: "USD" };
    await service.fileWaiting(USER, { merchantKey: "uber", categoryId: "eating-out", tagIds: [], updatedAt: "2026-12-02T18:00:00Z" });
    expectNoConversion(recorded);

    // A second source merged into each.
    txns.seed(
      USER,
      transaction({ id: "dup-crc", accountId: "bac-crc", currency: "CRC", amountMinor: 1400000, localDate: "2026-10-14", sources: ["csv"], sourceRefs: { csv: "fp-1" }, possibleDuplicateOf: crc.id }),
      transaction({ id: "dup-usd", accountId: "bac-crc", currency: "USD", amountMinor: 4000, localDate: "2026-10-14", sources: ["gmail"], sourceRefs: { gmail: "msg-1" }, possibleDuplicateOf: usd.id }),
    );
    recorded["dup-crc"] = { amountMinor: 1400000, currency: "CRC" };
    recorded["dup-usd"] = { amountMinor: 4000, currency: "USD" };
    const keepCrc = (await txns.get(USER, crc.id))!;
    const keepUsd = (await txns.get(USER, usd.id))!;
    await service.merge(USER, crc.id, "dup-crc", { keep: keepCrc.version, drop: 1 });
    await service.merge(USER, usd.id, "dup-usd", { keep: keepUsd.version, drop: 1 });
    delete recorded["dup-crc"];
    delete recorded["dup-usd"];
    expectNoConversion(recorded);

    // An imported row that exactly matches an existing one merges into it.
    const existing = (await txns.get(USER, usd.id))!;
    await service.saveMatched(USER, { accountId: "bac-crc", localDate: "2026-10-14", direction: "out", kind: "purchase", currency: "USD", amountMinor: 4000, merchantRaw: "AMAZON MKTPLACE", source: "csv", sourceRef: "fp-2" }, { type: "exact", existing });
    expectNoConversion(recorded);

    const latest = (await txns.get(USER, crc.id))!;
    await service.delete(USER, crc.id, latest.version);
    delete recorded[crc.id];
    expectNoConversion(recorded);
    expect(stored().map((t) => t.id).sort()).toEqual([usd.id, "wait-usd"].sort());
  });

  it("saves statement rows in one batch with the amount and currency of each row", async () => {
    const rows = [
      { parsed: { accountId: "bac-usd", localDate: "2026-10-03", direction: "out" as const, kind: "purchase" as const, currency: "USD" as const, amountMinor: 1299, merchantRaw: "NETFLIX", source: "csv" as const, sourceRef: "fp-a" }, extraItems: [] },
      { parsed: { accountId: "bac-usd", localDate: "2026-10-03", direction: "out" as const, kind: "purchase" as const, currency: "USD" as const, amountMinor: 50001, merchantRaw: "WALMART", source: "csv" as const, sourceRef: "fp-b" }, extraItems: [] },
    ];
    const saved = await service.saveBatch(USER, rows);
    expectNoConversion({ [saved[0].transactionId]: { amountMinor: 1299, currency: "USD" }, [saved[1].transactionId]: { amountMinor: 50001, currency: "USD" } });
  });
});
