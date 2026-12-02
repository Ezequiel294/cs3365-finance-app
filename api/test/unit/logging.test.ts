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
