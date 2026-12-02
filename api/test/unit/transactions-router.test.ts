import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { TransactionQueryService } from "../../src/services/transaction-query-service";
import { TransactionService } from "../../src/services/transaction-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions, transaction } from "../helpers/fake-transactions";
import { TestFactory } from "../helpers/test-factory";
import { globalCategories } from "../helpers/fake-reference";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
let ref: FakeReference;
let txns: FakeTransactions;

function store() {
  return { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); } };
}

function app() {
  const service = new TransactionService({ reference: ref, catalog: ref, transactions: txns, store: store(), clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "txn-new" });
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

describe("DELETE /api/transactions/{id}", () => {
  function appWith(deleteImpl: (userId: string, id: string, version: number) => Promise<void>) {
    const service = { delete: deleteImpl } as unknown;
    return createApp(new TestFactory({ transactionService: service }), silent);
  }
  async function del(deleteImpl: (userId: string, id: string, version: number) => Promise<void>, query: Record<string, string>) {
    const result = await appWith(deleteImpl).resolve(httpEvent({ method: "DELETE", path: "/api/transactions/a", query }), lambdaContext);
    return { status: result.statusCode, body: parseBody(result) as any };
  }

  it("returns 204 on success", async () => {
    const { status } = await del(async () => {}, { version: "1" });
    expect(status).toBe(204);
  });

  it("returns 400 without a version", async () => {
    const { status } = await del(async () => {}, {});
    expect(status).toBe(400);
  });

  it("maps NotFoundError to 404", async () => {
    const { NotFoundError } = await import("../../src/errors");
    const { status } = await del(async () => { throw new NotFoundError(); }, { version: "1" });
    expect(status).toBe(404);
  });

  it("maps ConflictError to 409 with its message", async () => {
    const { ConflictError } = await import("../../src/errors");
    const { status, body } = await del(async () => { throw new ConflictError("This transaction changed since you opened it. Reload and try again."); }, { version: "1" });
    expect(status).toBe(409);
    expect(body.message).toMatch(/changed since you opened it/);
  });
});

describe("PATCH /api/transactions/{id} (contracts/api.md 'Transactions')", () => {
  beforeEach(() => {
    ref.seedGlobal(...globalCategories());
    ref.seedTags("user-1", { id: "uni", name: "University", scope: "user" });
    txns.seed("user-1", transaction({ id: "t1", version: 1, tagIds: [] }));
  });

  const patch = (body: unknown, id = "t1") => call({ method: "PATCH", path: `/api/transactions/${id}`, body });

  it("200 with {transaction, offerRule}", async () => {
    const { status, body } = await patch({ categoryId: "groceries", tagIds: ["uni"] });
    expect(status).toBe(200);
    expect(body.transaction).toMatchObject({ id: "t1", categoryId: "groceries", tagIds: ["uni"], categorizedBy: "user", version: 2 });
    expect(body).toHaveProperty("offerRule");
  });

  it("400 fields.categoryId for removing a category or an unknown id", async () => {
    await patch({ categoryId: "groceries" });
    const removed = await patch({ categoryId: null });
    expect(removed.status).toBe(400);
    expect(removed.body.fields.categoryId).toBe("A category can be changed but not removed.");
    const unknown = await patch({ categoryId: "nope" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields).toHaveProperty("categoryId");
  });

  it("400 fields.tagIds for an unknown id or more than 20 tags", async () => {
    const unknown = await patch({ tagIds: ["nope"] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields).toHaveProperty("tagIds");
    const many = await patch({ tagIds: Array.from({ length: 21 }, (_, i) => `t${i}`) });
    expect(many.status).toBe(400);
    expect(many.body.fields.tagIds).toBe("A transaction can have up to 20 tags.");
  });

  it("400 fields.kind for a type of the other direction", async () => {
    const { status, body } = await patch({ kind: "income" });
    expect(status).toBe(400);
    expect(body.fields).toHaveProperty("kind");
  });

  it("400 for an empty body", async () => {
    expect((await patch({})).status).toBe(400);
  });

  it("404 for a transaction that no longer exists", async () => {
    const { status, body } = await patch({ categoryId: "groceries" }, "gone");
    expect(status).toBe(404);
    expect(body.message).toBe("This transaction no longer exists. Reload the page.");
  });

  it("409 after one automatic retry", async () => {
    const failing = new TransactionService({ reference: ref, catalog: ref, transactions: txns, store: { async transactWrite() { throw Object.assign(new Error("x"), { name: "TransactionCanceledException", CancellationReasons: [{ Code: "ConditionalCheckFailed" }] }); } }, clock: { now: () => new Date(), today: () => "2026-12-01" } });
    const result = await createApp(new TestFactory({ transactionService: failing }), silent).resolve(httpEvent({ method: "PATCH", path: "/api/transactions/t1", body: { categoryId: "groceries" } }), lambdaContext);
    expect(result.statusCode).toBe(409);
    expect((parseBody(result) as { message: string }).message).toBe("This transaction changed while you were saving. Reload and try again.");
  });
});
