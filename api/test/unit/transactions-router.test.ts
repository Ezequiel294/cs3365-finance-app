import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { TransactionQueryService } from "../../src/services/transaction-query-service";
import { TransactionService } from "../../src/services/transaction-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
let ref: FakeReference;
let txns: FakeTransactions;

function store() {
  return { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); } };
}

function app() {
  const service = new TransactionService({ reference: ref, transactions: txns, store: store(), clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "txn-new" });
  return createApp(new TestFactory({ transactionService: service, transactionQueryService: new TransactionQueryService(txns) }), silent);
}

async function call(options: Parameters<typeof httpEvent>[0]) {
  const result = await app().resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {
  ref = new FakeReference();
  txns = new FakeTransactions();
  ref.seed("user-1", account({ id: "acc-1", currency: "CRC" }));
});

describe("Transactions routes (contracts/api.md)", () => {
  it("POST /api/transactions creates: 201", async () => {
    const { status, body } = await call({ method: "POST", path: "/api/transactions", body: { accountId: "acc-1", direction: "out", amountMinor: 500000, currency: "CRC", localDate: "2026-12-01" } });
    expect(status).toBe(201);
    expect(body).toMatchObject({ id: "txn-new", kind: "purchase", amountMinor: 500000 });
  });

  it("POST with a bad body: 400", async () => {
    const { status, body } = await call({ method: "POST", path: "/api/transactions", body: { accountId: "acc-1", direction: "out", amountMinor: 0, currency: "CRC", localDate: "2026-12-01" } });
    expect(status).toBe(400);
    expect(body.fields).toHaveProperty("amountMinor");
  });

  it("POST to an unknown account: 404", async () => {
    const { status } = await call({ method: "POST", path: "/api/transactions", body: { accountId: "nope", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-12-01" } });
    expect(status).toBe(404);
  });

  it("GET /api/transactions returns the range and latestMonthWithData", async () => {
    txns.seed("user-1", transaction({ id: "a", localDate: "2026-12-01" }));
    const { status, body } = await call({ path: "/api/transactions", query: { from: "2026-12-01", to: "2026-12-31" } });
    expect(status).toBe(200);
    expect(body.transactions.map((t: { id: string }) => t.id)).toEqual(["a"]);
    expect(body.latestMonthWithData).toBe("2026-12");
  });
});
