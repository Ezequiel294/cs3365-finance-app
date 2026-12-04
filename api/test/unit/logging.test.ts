import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { S3Event } from "aws-lambda";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Constitution VII: logs never contain amounts, merchants, account numbers, or email bodies.
 * Everything that reaches the Powertools logger (the one sink that ships to CloudWatch) is
 * captured, along with console output, while a manual entry, a statement import, and an email
 * run end to end through the real handlers with mocked services.
 */
const sink = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("@aws-lambda-powertools/logger", () => {
  class Logger {
    info(...args: unknown[]) { sink.calls.push(["info", ...args]); }
    warn(...args: unknown[]) { sink.calls.push(["warn", ...args]); }
    error(...args: unknown[]) { sink.calls.push(["error", ...args]); }
    debug(...args: unknown[]) { sink.calls.push(["debug", ...args]); }
  }
  return { Logger };
});

const pipeline = vi.hoisted(() => ({ processCsv: vi.fn(), ingestRawEmail: vi.fn() }));
vi.mock("../../src/factory", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/factory")>();
  class ServiceFactory extends original.ServiceFactory {
    // Both handlers build their pipeline from the factory; the test supplies it.
    override ingestPipeline() {
      return pipeline as never;
    }
  }
  return { ...original, ServiceFactory };
});

const { createApp } = await import("../../src/handlers/api");
const { handler: importWorker } = await import("../../src/handlers/import-worker");
const { TestFactory } = await import("../helpers/test-factory");
const { TransactionService } = await import("../../src/services/transaction-service");
const { account, FakeReference } = await import("../helpers/fake-reference");
const { FakeTransactions } = await import("../helpers/fake-transactions");
const { httpEvent, lambdaContext } = await import("../helpers/events");

const SAMPLES = join(__dirname, "..", "..", "..", "docs", "samples");
const BAC_ALERT = readFileSync(join(SAMPLES, "bac-card-alert.eml"), "utf8");

const IBAN = "CR00010200000123456781";
const FORBIDDEN = [
  "500000", "5,000", "₡5", // the manual entry's amount
  "203243", "2,032.43", "191367", "1,913.67", // the statement's totals
  "2,000.00", "200000", // the alert's amount
  "FM ESC", "AVENIDA ESCAZU", "Super Fresh", // merchants
  IBAN, "123456781", "1111", // account and card numbers
  "MIME-Version", "Content-Type", "notificacionbac", "Comercio", // email body
];

let consoleOut: string[];

function logged(): string {
  return JSON.stringify(sink.calls) + consoleOut.join("\n");
}

function expectClean() {
  const text = logged();
  for (const value of FORBIDDEN) expect(text, `log contains "${value}"`).not.toContain(value);
}

beforeEach(() => {
  sink.calls.length = 0;
  consoleOut = [];
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => { consoleOut.push(args.map(String).join(" ")); });
  }
  pipeline.processCsv.mockReset();
  pipeline.ingestRawEmail.mockReset();
});

describe("Logs carry no amounts, merchants, account numbers, or email bodies (constitution VII)", () => {
  it("a manual entry, saved and failed", async () => {
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "acc-1", currency: "CRC", iban: IBAN, cardLast4s: ["1111"] }));
    const txns = new FakeTransactions();
    let fail = false;
    const store = {
      async transactWrite(items: unknown[]) {
        if (fail) throw new Error(`Write failed for ${JSON.stringify(items)}`);
        txns.apply(items);
        ref.apply(items);
      },
    };
    const service = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => "txn-1" });
    const app = createApp(new TestFactory({ transactionService: service }));
    const body = { accountId: "acc-1", direction: "out", amountMinor: 500000, currency: "CRC", localDate: "2026-12-01", merchantRaw: "Super Fresh" };

    const ok = await app.resolve(httpEvent({ method: "POST", path: "/api/transactions", body }), lambdaContext);
    expect(ok.statusCode).toBe(201);
    fail = true;
    const failed = await app.resolve(httpEvent({ method: "POST", path: "/api/transactions", body }), lambdaContext);
    expect(failed.statusCode).toBe(500);

    expect(sink.calls.some((c) => c[0] === "error")).toBe(true); // the failure was logged…
    expectClean(); // …without the entry's data
  });

  it("a statement import, processed and failed", async () => {
    pipeline.processCsv.mockResolvedValueOnce({
      id: "imp-1", accountId: "acc-1", fileHash: "f".repeat(64), fileName: "bac-statement-usd.csv", status: "DONE",
      templateId: "bac-transacciones-mes", statementIban: IBAN, holderName: "ANA PEREZ", imported: 65, transfers: 58, merged: 0, skipped: 0,
      checksum: { ok: true, outMinor: 203243, inMinor: 191367, expectedOutMinor: 203243, expectedInMinor: 191367 },
      rowErrors: [{ line: 7, reason: "Amount 2,032.43 at Super Fresh is not a number", raw: `${IBAN};FM ESC AVENIDA ESCAZU` }],
    });
    pipeline.processCsv.mockRejectedValueOnce(new Error(`Row ${IBAN} FM ESC AVENIDA ESCAZU 2,000.00 could not be saved`));
    const event = (id: string) => ({ Records: [{ s3: { object: { key: `imports/user-1/${id}.csv` } } }] }) as unknown as S3Event;

    await importWorker(event("imp-1"));
    await expect(importWorker(event("imp-2"))).rejects.toThrow();

    expect(sink.calls.map((c) => c[0])).toEqual(["info", "error"]);
    expectClean();
  });

  it("an email, delivered and failed", async () => {
    let fail = false;
    const connectionService = { authenticate: async () => ({ userId: "user-1", connectionId: "c1" }), heartbeat: async () => {} };
    pipeline.ingestRawEmail.mockImplementation(async (_userId: string, mime: string) => {
      if (fail) throw new Error(`Could not parse ${mime.slice(0, 400)}`);
      return { status: "recorded" };
    });
    const app = createApp(new TestFactory({ connectionService }));
    const send = () =>
      app.resolve(httpEvent({ method: "POST", path: "/ingest/gmail", rawBody: BAC_ALERT, sub: null, headers: { authorization: "Bearer key" } }), lambdaContext);

    expect((await send()).statusCode).toBe(200);
    fail = true;
    expect((await send()).statusCode).toBe(500);

    expect(sink.calls.some((c) => c[0] === "error")).toBe(true);
    expectClean();
  });
});

describe("Feature 002 logs carry no amounts, merchants, merchant keys, or category names tied to a merchant (constitution VII)", () => {
  const MERCHANT_002 = [
    "super fresh", "super%20fresh", "super+fresh", // the merchant key, also as a URL segment
    "Gasolina", "gasolina", // a statement merchant filed by a rule
    "Groceries", "Fuel", "Hobby cooking", // category names
  ];
  const expectClean002 = () => {
    expectClean();
    const text = logged();
    for (const value of MERCHANT_002) expect(text, `log contains "${value}"`).not.toContain(value);
  };
  const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };

  async function services(failOn: () => boolean) {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { globalCategories } = await import("../helpers/fake-reference");
    const { RuleService } = await import("../../src/services/rule-service");
    const { CatalogService } = await import("../../src/services/catalog-service");
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "acc-1", currency: "CRC", iban: IBAN, cardLast4s: ["1111"] }));
    ref.seedGlobal(...globalCategories());
    const txns = new FakeTransactions();
    const aggs = new FakeAggregates();
    let n = 0;
    const store = {
      async transactWrite(items: unknown[]) {
        if (failOn()) throw new Error(`Write failed for ${JSON.stringify(items)}`);
        txns.apply(items); ref.apply(items); aggs.apply(items);
      },
    };
    const transactionService = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, store, clock, newId: () => `txn-${++n}` });
    const failing = (name: "putCategory" | "putRule") => async (...a: unknown[]) => {
      if (failOn()) throw new Error(`Put failed for ${JSON.stringify(a)}`);
      return (ref[name] as (...x: unknown[]) => Promise<void>).apply(ref, a);
    };
    const failingRef = Object.create(ref, { putCategory: { value: failing("putCategory") }, putRule: { value: failing("putRule") } });
    const ruleService = new RuleService({ rules: failingRef, catalog: ref, transactions: transactionService, clock });
    const catalogService = new CatalogService(failingRef);
    return { ref, txns, aggs, store, transactionService, ruleService, catalogService };
  }

  it("a category edit and a rule save that files waiting transactions, saved and failed", async () => {
    let fail = false;
    const s = await services(() => fail);
    const app = createApp(new TestFactory({ transactionService: s.transactionService, ruleService: s.ruleService }));
    const entry = { accountId: "acc-1", direction: "out", amountMinor: 500000, currency: "CRC", localDate: "2026-12-01", merchantRaw: "Super Fresh" };
    for (let i = 0; i < 3; i++) expect((await app.resolve(httpEvent({ method: "POST", path: "/api/transactions", body: entry }), lambdaContext)).statusCode).toBe(201);

    const edit = () => app.resolve(httpEvent({ method: "PATCH", path: "/api/transactions/txn-1", body: { categoryId: "groceries" } }), lambdaContext);
    const save = () => app.resolve(httpEvent({ method: "PUT", path: `/api/rules/${encodeURIComponent("super fresh")}`, body: { categoryId: "groceries", tagIds: [] } }), lambdaContext);
    expect((await edit()).statusCode).toBe(200);
    const saved = await save();
    expect(saved.statusCode).toBe(200);
    expect(JSON.parse(saved.body as string).filed).toBe(2);

    fail = true;
    expect((await app.resolve(httpEvent({ method: "POST", path: "/api/transactions", body: entry }), lambdaContext)).statusCode).toBe(500);
    expect((await edit()).statusCode).toBe(500);
    expect((await save()).statusCode).toBe(500);

    expect(sink.calls.filter((c) => c[0] === "error").length).toBeGreaterThanOrEqual(3);
    expectClean002();
  });

  it("a catalog create, saved and failed", async () => {
    let fail = false;
    const s = await services(() => fail);
    const app = createApp(new TestFactory({ catalogService: s.catalogService }));
    const create = () => app.resolve(httpEvent({ method: "POST", path: "/api/categories", body: { name: "Hobby cooking" } }), lambdaContext);
    expect((await create()).statusCode).toBe(201);
    fail = true;
    expect((await app.resolve(httpEvent({ method: "POST", path: "/api/categories", body: { name: "Hobby cooking 2" } }), lambdaContext)).statusCode).toBe(500);
    expect(sink.calls.some((c) => c[0] === "error")).toBe(true);
    expectClean002();
  });

  it("a statement import filed by the user's rules, processed and failed", async () => {
    const { IngestPipeline } = await import("../../src/ingest/ingest-pipeline");
    const { FakeIngestion } = await import("../helpers/fake-ingestion");
    const { FakeRawStore } = await import("../helpers/fake-raw-store");
    let fail = false;
    const s = await services(() => fail);
    const usd = account({ id: "bac-usd", name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [] });
    s.ref.seed("user-1", usd);
    await s.ref.putRule("user-1", { merchantKey: "sinpe movil gasolina", categoryId: "fuel", tagIds: [], updatedAt: "x" });
    const ingestion = new FakeIngestion();
    const raw = new FakeRawStore();
    const real = new IngestPipeline({ ingestion, reference: s.ref, raw, transactions: s.transactionService, clock });
    for (const id of ["imp-1", "imp-2"]) {
      raw.put(`imports/user-1/${id}.csv`, new Uint8Array(readFileSync(join(SAMPLES, "bac-statement-usd.csv"))));
      await ingestion.putImport("user-1", { id, accountId: "bac-usd", fileHash: id, fileName: "bac-statement-usd.csv", status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    }
    pipeline.processCsv.mockImplementation((userId: string, importId: string) => real.processCsv(userId, importId));
    const event = (id: string) => ({ Records: [{ s3: { object: { key: `imports/user-1/${id}.csv` } } }] }) as unknown as S3Event;

    await importWorker(event("imp-1"));
    const filed = [...s.txns.items.get("user-1")!.values()].filter((t) => t.categorizedBy === "rule");
    expect(filed.length).toBeGreaterThan(0);
    fail = true;
    await importWorker(event("imp-2"));
    expect(sink.calls.map((c) => c[0])).toEqual(["info", "error", "info"]);
    expectClean002();
  });
});

describe("Feature 003 logs carry no amounts, limits, budget names, or merchants (constitution VII)", () => {
  const SECRET_003 = ["Viaje secreto", "viaje secreto", "4321000", "43,210", "₡43", "7654300", "76,543", "PANADERIA TRIGO", "panaderia trigo"];
  const expectClean003 = () => {
    expectClean();
    const text = logged();
    for (const value of SECRET_003) expect(text, `log contains "${value}"`).not.toContain(value);
  };

  async function app(fail: { on: boolean }) {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { globalCategories } = await import("../helpers/fake-reference");
    const { BudgetService } = await import("../../src/services/budget-service");
    const { BudgetAnalyticsService } = await import("../../src/services/budget-analytics-service");
    const { SettingsService } = await import("../../src/services/settings-service");
    const { AppLogger } = await import("../../src/logger");
    const { Logger } = await import("@aws-lambda-powertools/logger");
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "acc-1" }));
    ref.seedGlobal(...globalCategories());
    const aggs = new FakeAggregates();
    const txns = new FakeTransactions();
    const boom = <T extends object>(o: T, names: string[]) =>
      new Proxy(o, { get: (t, k, r) => (names.includes(String(k)) && fail.on ? async () => { throw new Error("Viaje secreto 4321000 PANADERIA TRIGO"); } : Reflect.get(t, k, r)) });
    const budgets = boom(ref, ["putBudget", "updateBudget", "deleteBudget", "listBudgets", "putSettings", "getSettings"]);
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    const transactionService = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock, store: { async transactWrite(i: unknown[]) { if (fail.on) throw new Error("Viaje secreto 7654300 PANADERIA TRIGO"); txns.apply(i); ref.apply(i); aggs.apply(i); } } });
    let n = 0;
    const factory = new TestFactory({
      transactionService,
      budgetService: new BudgetService({ budgets, catalog: ref, clock, newId: () => `01B${++n}` }),
      budgetAnalyticsService: new BudgetAnalyticsService({ budgets, slices: aggs, settings: budgets }),
      settingsService: new SettingsService({ settings: budgets, accounts: budgets, counts: aggs }),
    });
    return createApp(factory, new AppLogger(new Logger() as never));
  }

  it("a budget create, edit, and delete, a progress and burn-down read, a settings save, and a transaction write with its slice, saved and failed", async () => {
    const fail = { on: false };
    const a = await app(fail);
    const send = (method: string, path: string, body?: unknown, query?: Record<string, string>) => a.resolve(httpEvent({ method, path, body, query }), lambdaContext);
    const budget = { name: "Viaje secreto", currency: "CRC", limitMinor: 4321000, period: "MONTHLY", categoryIds: [], tagIds: [] };
    const purchase = { accountId: "acc-1", direction: "out", amountMinor: 7654300, currency: "CRC", localDate: "2026-12-01", merchantRaw: "PANADERIA TRIGO" };
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(201);
    expect((await send("POST", "/api/budgets", budget)).statusCode).toBe(201);
    expect((await send("PATCH", "/api/budgets/01B1", { name: "Viaje secreto 2", limitMinor: 7654300, version: 1 })).statusCode).toBe(200);
    expect((await send("GET", "/api/analytics/budgets")).statusCode).toBe(200);
    expect((await send("GET", "/api/analytics/budgets/01B1", undefined, { view: "burndown" })).statusCode).toBe(200);
    expect((await send("PUT", "/api/settings", { weekStart: "SUNDAY" })).statusCode).toBe(200);
    expect((await send("DELETE", "/api/budgets/01B1", undefined, { version: "2" })).statusCode).toBe(204);
    expectClean003();
    fail.on = true;
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(500);
    expect((await send("POST", "/api/budgets", budget)).statusCode).toBe(500);
    expect((await send("GET", "/api/analytics/budgets")).statusCode).toBe(500);
    expect((await send("PUT", "/api/settings", { weekStart: "MONDAY" })).statusCode).toBe(500);
    expect(sink.calls.filter((c) => c[0] === "error").length).toBeGreaterThanOrEqual(4);
    expectClean003();
  });
});

// 004 T060: the spending reads, the backfill, and a write with its month deltas log no amount,
// category, tag, budget name, or merchant (constitution VII).
describe("Feature 004 logs carry no amounts, names, or merchants (constitution VII)", () => {
  const SECRET_004 = ["Comida secreta", "Etiqueta secreta", "Presupuesto secreto", "5432100", "54,321", "₡54", "3210987", "PULPERIA LUNA", "pulperia luna"];
  const expectClean004 = () => {
    expectClean();
    const text = logged();
    for (const value of SECRET_004) expect(text, `log contains "${value}"`).not.toContain(value);
  };

  async function app(fail: { on: boolean }) {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { budget } = await import("../helpers/fake-reference");
    const { SpendingAnalyticsService } = await import("../../src/services/spending-analytics-service");
    const { AppLogger } = await import("../../src/logger");
    const { Logger } = await import("@aws-lambda-powertools/logger");
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "acc-1" }));
    ref.seedCategories("user-1", { id: "c1", name: "Comida secreta", scope: "user" });
    ref.seedTags("user-1", { id: "t1", name: "Etiqueta secreta", scope: "user" });
    ref.seedBudgets("user-1", budget({ id: "b1", name: "Presupuesto secreto", period: "MONTHLY", tagIds: ["t1"], limitMinor: 3210987 }));
    const aggs = new FakeAggregates();
    const txns = new FakeTransactions();
    const boom = <T extends object>(o: T, names: string[]) =>
      new Proxy(o, { get: (t, k, r) => (names.includes(String(k)) && fail.on ? async () => { throw new Error("Comida secreta 5432100 PULPERIA LUNA"); } : Reflect.get(t, k, r)) });
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    const transactionService = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock, store: { async transactWrite(i: unknown[]) { if (fail.on) throw new Error("Etiqueta secreta 5432100 PULPERIA LUNA"); txns.apply(i); ref.apply(i); aggs.apply(i); } } });
    const factory = new TestFactory({
      transactionService,
      spendingAnalyticsService: new SpendingAnalyticsService({ aggregates: boom(aggs, ["getMonths", "getMonth"]), transactions: txns, reference: ref }),
    });
    return createApp(factory, new AppLogger(new Logger() as never));
  }

  it("a spending summary, category and tag breakdowns, and a write with its month deltas, saved and failed", async () => {
    const fail = { on: false };
    const a = await app(fail);
    const send = (method: string, path: string, body?: unknown, query?: Record<string, string>) => a.resolve(httpEvent({ method, path, body, query }), lambdaContext);
    const purchase = { accountId: "acc-1", direction: "out", amountMinor: 5432100, currency: "CRC", localDate: "2026-12-01", merchantRaw: "PULPERIA LUNA", categoryId: "c1", tagIds: ["t1"] };
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(201);
    expect((await send("GET", "/api/analytics/spending", undefined, { from: "2026-01", to: "2026-12" })).statusCode).toBe(200);
    expect((await send("GET", "/api/analytics/spending", undefined, { month: "2026-12", currency: "CRC", groupBy: "category" })).statusCode).toBe(200);
    expect((await send("GET", "/api/analytics/spending", undefined, { month: "2026-12", currency: "CRC", groupBy: "tag" })).statusCode).toBe(200);
    expectClean004();
    fail.on = true;
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(500);
    expect((await send("GET", "/api/analytics/spending", undefined, { from: "2026-01", to: "2026-12" })).statusCode).toBe(500);
    expect((await send("GET", "/api/analytics/spending", undefined, { month: "2026-12", currency: "CRC", groupBy: "tag" })).statusCode).toBe(500);
    expect(sink.calls.filter((c) => c[0] === "error").length).toBeGreaterThanOrEqual(3);
    expectClean004();
  });

  it("the backfill prints counts only", async () => {
    const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
    const { DynamoDBDocumentClient, PutCommand, QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const { mockClient } = await import("aws-sdk-client-mock");
    const { backfillMonthTotals } = await import("../../scripts/backfill-month-totals");
    const ddb = mockClient(DynamoDBDocumentClient);
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "TXN#2026-12-01#a", localDate: "2026-12-01", kind: "purchase", currency: "CRC", amountMinor: 5432100, merchantRaw: "PULPERIA LUNA", tagIds: [] }] });
    ddb.on(PutCommand).resolves({});
    const r = await backfillMonthTotals(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" })), { transactionsTable: "T", aggregatesTable: "A", user: "u1" });
    const line = `read ${r.scanned} items, ${r.transactions} counted transactions, put ${r.totals} month totals and ${r.untagged} untagged items`;
    for (const value of SECRET_004) expect(line).not.toContain(value);
    expect(Object.values(r).every((v) => typeof v === "number")).toBe(true);
    ddb.restore();
  });
});

// 005 T044: the BCCR check, the rate route, a settings save, the currency backfill, and a write
// with its CURRENCY delta log no token, Authorization header, amount, or merchant
// (constitution VII; research R10).
describe("Feature 005 logs carry no token, header, amount, or merchant (constitution VII)", () => {
  const TOKEN = "bccr-token-SECRETO-9f8e7d";
  const SECRET_005 = [TOKEN, "Bearer", "authorization", "Authorization", "6543210", "65,432", "₡65", "PANADERIA SOL", "panaderia sol", "511.12345"];
  const expectClean005 = () => {
    expectClean();
    const text = logged();
    for (const value of SECRET_005) expect(text, `log contains "${value}"`).not.toContain(value);
  };

  async function app(answer: "ok" | "fail" | "hang", writesFail: { on: boolean }) {
    const { FakeAggregates } = await import("../helpers/fake-aggregates");
    const { FxService } = await import("../../src/services/fx-service");
    const { SettingsService } = await import("../../src/services/settings-service");
    const { BccrRateProvider } = await import("../../src/fx/bccr-rate-provider");
    const { FixedClock } = await import("../../src/clock");
    const { AppLogger } = await import("../../src/logger");
    const { Logger } = await import("@aws-lambda-powertools/logger");
    const logger = new AppLogger(new Logger() as never);
    const ref = new FakeReference();
    ref.seed("user-1", account({ id: "acc-1" }));
    const aggs = new FakeAggregates();
    const txns = new FakeTransactions();
    const clock = new FixedClock(new Date("2026-12-02T18:00:00Z"));
    const body = '{"datos":[{"series":[{"fecha":"2026-12-02","valorDatoPorPeriodo":511.12345}]}]}';
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      if (answer === "fail") return new Response(`{"error":"token ${TOKEN} refused"}`, { status: 401 });
      if (answer === "hang") return new Promise((_r, reject) => init.signal?.addEventListener("abort", () => reject(new Error(`aborted with Bearer ${TOKEN}`))));
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    const provider = new BccrRateProvider({ fetch: fetchImpl, parameters: { get: async () => ({ "/FinanceApp/bccr/endpoint": "https://bccr.example/api", "/FinanceApp/bccr/token": TOKEN }) }, path: "/FinanceApp/bccr", indicator: "317", logger, timeoutMs: 20 });
    const transactionService = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock, store: { async transactWrite(i: unknown[]) { if (writesFail.on) throw new Error("CURRENCY#CRC 6543210 PANADERIA SOL"); txns.apply(i); ref.apply(i); aggs.apply(i); } } });
    const factory = new TestFactory({
      transactionService,
      fxService: new FxService({ store: aggs, provider, clock }),
      settingsService: new SettingsService({ settings: ref, accounts: ref, counts: aggs }),
    });
    return createApp(factory, logger);
  }

  it.each(["ok", "fail", "hang"] as const)("a BCCR check (%s) through GET /api/fx/rate, a settings save, and a write with its CURRENCY delta, saved and failed", async (answer) => {
    const writesFail = { on: false };
    const a = await app(answer, writesFail);
    const send = (method: string, path: string, body?: unknown) => a.resolve(httpEvent({ method, path, body }), lambdaContext);
    expect((await send("GET", "/api/fx/rate")).statusCode).toBe(200);
    expect((await send("PUT", "/api/settings", { combinedCurrency: "USD" })).statusCode).toBe(200);
    const purchase = { accountId: "acc-1", direction: "out", amountMinor: 6543210, currency: "CRC", localDate: "2026-12-02", merchantRaw: "PANADERIA SOL" };
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(201);
    writesFail.on = true;
    expect((await send("POST", "/api/transactions", purchase)).statusCode).toBe(500);
    expect(sink.calls.some((c) => c[1] === "bccr rate check")).toBe(true);
    expectClean005();
  });

  it("the currency backfill prints counts only", async () => {
    const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
    const { DynamoDBDocumentClient, PutCommand, QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const { mockClient } = await import("aws-sdk-client-mock");
    const { backfillCurrencyCounts } = await import("../../scripts/backfill-currency-counts");
    const ddb = mockClient(DynamoDBDocumentClient);
    ddb.on(QueryCommand).resolves({ Items: [{ PK: "USER#u1", SK: "TXN#2026-12-01#a", localDate: "2026-12-01", kind: "purchase", currency: "CRC", amountMinor: 6543210, merchantRaw: "PANADERIA SOL" }] });
    ddb.on(PutCommand).resolves({});
    const r = await backfillCurrencyCounts(DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-2" })), { transactionsTable: "T", aggregatesTable: "A", user: "u1" });
    const line = `read ${r.scanned} items, ${r.transactions} transactions, put ${r.counts} currency counts`;
    for (const value of SECRET_005) expect(line).not.toContain(value);
    expect(Object.values(r).every((v) => typeof v === "number")).toBe(true);
    ddb.restore();
  });
});

describe("Feature 006 logs carry no Message-ID, object key, unparsed reason, amount, or merchant (constitution VII, research R11)", () => {
  const MESSAGE_ID = "CAF-006-msg-4f3e2d1c@baccredomatic.cr";
  const KEY = `raw/user-1/${MESSAGE_ID}.eml`;
  const SECRET_006 = [MESSAGE_ID, KEY, ".eml", "raw/user-1", "UNKNOWN_CARD", "UNPARSED#", "MSG#", "tok-006-key"];
  const expectClean006 = () => {
    expectClean();
    const text = logged();
    for (const value of SECRET_006) expect(text, `log contains "${value}"`).not.toContain(value);
  };

  async function app(raw: { fail: "none" | "delete" | "list" }) {
    const { ConnectionService } = await import("../../src/services/connection-service");
    const { ReviewService } = await import("../../src/services/review-service");
    const { MissingObjectError } = await import("../../src/errors");
    const { FixedClock } = await import("../../src/clock");
    const clock = new FixedClock(new Date("2026-12-01T18:00:00Z"));
    const objects = new Map<string, string>([[KEY, "2026-11-30T10:00:00.000Z"]]);
    const unparsed = new Map<string, unknown>([[MESSAGE_ID, { messageId: MESSAGE_ID, reason: "UNKNOWN_CARD:1111", receivedAt: "2026-11-30T10:00:00.000Z" }]]);
    const connections = new Map<string, any>([["c1", { id: "c1", type: "gmail", status: "active", tokenPrefix: "tok-00", tokenHash: "h", createdAt: "2026-11-01T00:00:00Z", userId: "user-1" }]]);
    const connectionService = new ConnectionService({
      ingestion: {
        listConnections: async () => [...connections.values()].map((c) => ({ ...c })),
        getToken: async () => undefined,
        writeConnection: async (c: any) => { connections.set(c.id, c); },
        writeConnections: async () => {},
        touchConnection: async () => {},
        countUnparsed: async () => unparsed.size,
        deleteUnparsedAll: async () => { if (raw.fail === "delete") throw new Error(`BatchWriteItem failed for UNPARSED#2026-11-30#${MESSAGE_ID} UNKNOWN_CARD:1111`); unparsed.clear(); return 0; },
      },
      raw: {
        listRawEmails: async () => { if (raw.fail === "list") throw new Error(`AccessDenied listing raw/user-1/ near ${KEY}`); return [...objects].map(([key, lastModified]) => ({ key, lastModified })); },
        deleteObjects: async (keys: string[]) => { if (raw.fail === "delete") return keys; for (const k of keys) objects.delete(k); return []; },
      },
      senders: () => [],
      clock,
    });
    const messages = new Map<string, any>([[MESSAGE_ID, { messageId: MESSAGE_ID, status: "unparsed", reason: "UNKNOWN_CARD:1111", receivedAt: new Date(Date.now() - 86400_000).toISOString() }]]);
    const reviewService = new ReviewService({
      ingestion: {
        getMessage: async (_u: string, id: string) => messages.get(id),
        updateMessage: async (_u: string, m: any) => { messages.set(m.messageId, { ...messages.get(m.messageId), ...m }); },
        deleteUnparsed: async (_u: string, e: any) => { unparsed.delete(e.messageId); },
        listUnparsed: async () => [...unparsed.values()] as never,
      },
      pipeline: { reprocessFromStore: async () => { throw new MissingObjectError(KEY); } },
    });
    return createApp(new TestFactory({ connectionService, reviewService }));
  }

  it.each(["none", "delete", "list"] as const)("the held count, Delete them now, Disconnect, and a retry of a deleted email (storage failing: %s)", async (fail) => {
    const a = await app({ fail });
    const send = (method: string, path: string) => a.resolve(httpEvent({ method, path }), lambdaContext);
    expect((await send("GET", "/api/connections/gmail/emails")).statusCode).toBe(fail === "list" ? 503 : 200);
    expect((await send("DELETE", "/api/connections/gmail/emails")).statusCode).toBe(fail === "none" ? 200 : 503);
    expect((await send("DELETE", "/api/connections/c1")).statusCode).toBe(200);
    expect((await send("POST", `/api/review/messages/${encodeURIComponent(MESSAGE_ID)}/retry`)).statusCode).toBe(410);
    expect(sink.calls.some((c) => c[1] === "held emails deleted")).toBe(true);
    expectClean006();
  });
});

describe("Feature 007 logs carry no units, prices, amounts, fees, or broker names (constitution VII, research R18)", () => {
  const SECRET_007 = [
    "65331234", "0.65331234", // the buy's units
    "10987", "109.87", "4861", "48.61", "123457", "1,234.57", "1234.57", // amounts
    "155.37", "155370000", // the price
    "1914", "19.14", // the deposit fee (1.55% of $1,234.57)
    "Hapi Secreta", "Vanguard Secret World", // the broker's and the instrument's names
  ];
  const PRICE_KEYS = ["ticker", "provider", "status", "errorCode"];
  const WRITE_KEYS = ["transactionId", "type"];

  async function app() {
    const { InvestmentService } = await import("../../src/services/investment-service");
    const { ValuationService } = await import("../../src/services/valuation-service");
    const { PriceClient } = await import("../../src/prices/price-client");
    const { YahooChartPriceProvider } = await import("../../src/prices/yahoo-chart-price-provider");
    const { broker, FakeInvestmentDb } = await import("../helpers/fake-investments");
    const { FakePriceStore } = await import("../helpers/fake-prices");
    const fee = { flatCents: 0, percentBps: 155 };
    const db = new FakeInvestmentDb();
    db.seedBroker("user-1", broker("b1", "Hapi Secreta", { deposit: fee, withdrawal: fee, buy: { security: fee, crypto: fee }, sell: { security: fee, crypto: fee } }));
    const fetchImpl = async (url: string) => {
      if (url.includes("/VT?")) return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 155.37, regularMarketTime: 1_764_600_000, currency: "USD", instrumentType: "ETF", longName: "Vanguard Secret World" } }] } }), { status: 200 });
      if (url.includes("/VTX?")) return new Response("{}", { status: 404 });
      return new Response("busy", { status: 503 });
    };
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    let n = 0;
    const priceClient = new PriceClient({ store: new FakePriceStore(), provider: new YahooChartPriceProvider({ fetch: fetchImpl as unknown as typeof fetch }), clock });
    const investmentService = new InvestmentService({ brokers: db, investments: db, holdings: db, writer: db, clock, newId: () => `01L${String(++n).padStart(3, "0")}` });
    const valuationService = new ValuationService({ holdings: db, brokers: db, prices: priceClient, investments: db, clock });
    return { db, a: createApp(new TestFactory({ priceClient, investmentService, valuationService })) };
  }

  it("price refreshes, saved and failed, and every investment write, saved and failed", async () => {
    const { db, a } = await app();
    const send = async (method: string, path: string, body?: unknown, query?: Record<string, string>) => (await a.resolve(httpEvent({ method, path, body, query }), lambdaContext)).statusCode;
    const TX = "/api/investments/transactions";
    expect(await send("POST", TX, { type: "DEPOSIT", brokerId: "b1", localDate: "2026-12-01", amountCents: 123_457 })).toBe(201);
    expect(await send("POST", TX, { type: "BUY", brokerId: "b1", localDate: "2026-12-01", ticker: "VT", assetClass: "SECURITY", quantityE8: 65_331_234, grossCents: 10_987 })).toBe(201);
    expect(await send("POST", TX, { type: "BUY", brokerId: "b1", localDate: "2026-12-01", ticker: "BTC-USD", assetClass: "CRYPTO", quantityE8: 65_331_234, grossCents: 10_987 })).toBe(201);
    expect(await send("POST", TX, { type: "SELL", brokerId: "b1", localDate: "2026-12-01", ticker: "VT", quantityE8: 99_965_331_234, grossCents: 4_861 })).toBe(409);
    expect(await send("PATCH", `${TX}/01L002`, { grossCents: 4_861, version: 1 })).toBe(200);
    expect(await send("GET", "/api/portfolio/quote", undefined, { ticker: "VTX" })).toBe(404);
    expect(await send("GET", "/api/portfolio/valuation")).toBe(200);
    expect(await send("GET", "/api/portfolio/liquidation")).toBe(200);
    vi.spyOn(db, "transactWrite").mockRejectedValueOnce(new Error("TransactionCanceled at Hapi Secreta: 10987 for 65331234 units"));
    expect(await send("POST", TX, { type: "WITHDRAWAL", brokerId: "b1", localDate: "2026-12-01", amountCents: 10_987 })).toBe(500);
    expect(await send("DELETE", `${TX}/01L001`, undefined, { version: "1" })).toBe(204);

    const text = logged();
    for (const value of SECRET_007) expect(text, `log contains "${value}"`).not.toContain(value);
    const entries = sink.calls.map((c) => ({ message: String(c[1]), attrs: (c[2] ?? {}) as Record<string, unknown> }));
    const prices = entries.filter((e) => e.message.startsWith("price"));
    expect(prices.map((e) => e.message)).toEqual(expect.arrayContaining(["price refresh", "price refresh failed"]));
    for (const e of prices) expect(Object.keys(e.attrs).every((k) => PRICE_KEYS.includes(k)), JSON.stringify(e)).toBe(true);
    const writes = entries.filter((e) => e.message.startsWith("investment"));
    expect(writes.map((e) => e.message)).toEqual(expect.arrayContaining(["investment recorded", "investment corrected", "investment removed"]));
    for (const e of writes) expect(Object.keys(e.attrs).every((k) => WRITE_KEYS.includes(k)), JSON.stringify(e)).toBe(true);
  });
});
