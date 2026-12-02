import { beforeEach, describe, expect, it } from "vitest";
import { TransactionQueryService } from "../../src/services/transaction-query-service";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";

const USER = "user-1";
let txns: FakeTransactions;
let service: TransactionQueryService;

beforeEach(() => {
  txns = new FakeTransactions();
  service = new TransactionQueryService(txns);
});

describe("TransactionQueryService.list", () => {
  it("lists a date range newest first", async () => {
    txns.seed(USER, transaction({ id: "a", localDate: "2026-11-02" }), transaction({ id: "b", localDate: "2026-11-20" }), transaction({ id: "c", localDate: "2026-10-30" }));
    const { transactions } = await service.list(USER, "2026-11-01", "2026-11-30");
    expect(transactions.map((t) => t.id)).toEqual(["b", "a"]);
  });

  it("reports the latest month with data", async () => {
    txns.seed(USER, transaction({ id: "a", localDate: "2026-09-10" }), transaction({ id: "b", localDate: "2026-11-05" }));
    const { latestMonthWithData } = await service.list(USER, "2026-11-01", "2026-11-30");
    expect(latestMonthWithData).toBe("2026-11");
  });

  it("returns null for latestMonthWithData with no transactions", async () => {
    const { latestMonthWithData } = await service.list(USER, "2026-11-01", "2026-11-30");
    expect(latestMonthWithData).toBeNull();
  });
});
