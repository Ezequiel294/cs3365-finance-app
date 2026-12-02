import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../../src/errors";
import { TransactionService } from "../../src/services/transaction-service";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let ref: FakeReference;
let txns: FakeTransactions;
let service: TransactionService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1", transactionCount: 2 }));
  txns = new FakeTransactions();
  const store = { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); } };
  service = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "n" });
});

describe("TransactionService.merge (research R3 'Merged fields')", () => {
  it("keeps one transaction with the union of sources and the richer fields, and drops the other", async () => {
    txns.seed(
      USER,
      transaction({ id: "keep", localDate: "2026-11-10", amountMinor: 200000, sources: ["gmail"], sourceRefs: { gmail: "msg-1" }, occurredAt: "2026-11-10T12:18:00-06:00", merchantRaw: "FM ESC AVENIDA ESCAZU", version: 1, possibleDuplicateOf: "drop", reviewPK: "USER#user-1", reviewSK: "DUPLICATE#2026-11-10#keep" }),
      transaction({ id: "drop", localDate: "2026-11-10", amountMinor: 200000, sources: ["csv"], sourceRefs: { csv: "fp-1" }, statementRef: "15723379", kind: "purchase", merchantRaw: "FM ESC", version: 1, possibleDuplicateOf: "keep" }),
    );
    const merged = await service.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(merged.sources.sort()).toEqual(["csv", "gmail"]);
    expect(merged.sourceRefs).toEqual({ gmail: "msg-1", csv: "fp-1" });
    expect(merged.statementRef).toBe("15723379");
    expect(merged.occurredAt).toBe("2026-11-10T12:18:00-06:00");
    expect(merged.possibleDuplicateOf).toBeUndefined();
    expect(merged.reviewPK).toBeUndefined();
    expect(await txns.get(USER, "drop")).toBeUndefined();
    expect((await ref.getAccount(USER, "acc-1"))!.transactionCount).toBe(1);
  });

  it("keeps a hand-set merchant over an imported one", async () => {
    txns.seed(
      USER,
      transaction({ id: "keep", localDate: "2026-11-10", amountMinor: 200000, sources: ["manual"], merchantRaw: "Lunch with Ana", userSetFields: ["merchantRaw"], version: 1 }),
      transaction({ id: "drop", localDate: "2026-11-10", amountMinor: 200000, sources: ["gmail"], merchantRaw: "FM ESC AVENIDA ESCAZU", version: 1 }),
    );
    const merged = await service.merge(USER, "keep", "drop", { keep: 1, drop: 1 });
    expect(merged.merchantRaw).toBe("Lunch with Ana");
    expect(merged.userSetFields).toContain("merchantRaw");
  });
});

describe("TransactionService.merge — a stale version (T157, contracts/api.md)", () => {
  it("answers a failed version condition with ConflictError (409), not a 500", async () => {
    txns.seed(USER, transaction({ id: "keep", version: 1 }), transaction({ id: "drop", version: 1, sources: ["csv"] }));
    const failing = new TransactionService({ reference: ref, transactions: txns, store: { async transactWrite() { throw Object.assign(new Error("cancelled"), { name: "TransactionCanceledException", CancellationReasons: [{ Code: "ConditionalCheckFailed" }] }); } }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
    await expect(failing.merge(USER, "keep", "drop", { keep: 1, drop: 1 })).rejects.toBeInstanceOf(ConflictError);
  });
});
