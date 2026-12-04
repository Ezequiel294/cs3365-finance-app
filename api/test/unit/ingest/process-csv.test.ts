import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { IngestPipeline } from "../../../src/ingest/ingest-pipeline";
import { MissingObjectError } from "../../../src/errors";
import { TransactionService } from "../../../src/services/transaction-service";
import { account, FakeReference } from "../../helpers/fake-reference";
import { FakeIngestion } from "../../helpers/fake-ingestion";
import { FakeRawStore } from "../../helpers/fake-raw-store";
import { FakeTransactions } from "../../helpers/fake-transactions";

const SAMPLES = join(__dirname, "..", "..", "..", "..", "docs", "samples");
const USER = "user-1";
const BAC_USD = "bac-usd";

function sampleBytes(file: string) {
  return new Uint8Array(readFileSync(join(SAMPLES, file)));
}

function setup() {
  const ref = new FakeReference();
  ref.seed(
    USER,
    account({ id: BAC_USD, name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [] }),
    account({ id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", iban: "CR00010200000123456781", cardLast4s: ["1111"] }),
    account({ id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", iban: undefined, cardLast4s: [] }),
  );
  const txns = new FakeTransactions();
  const ingestion = new FakeIngestion();
  const raw = new FakeRawStore();
  const claims = new Set<string>();
  const store = {
    async transactWrite(items: Array<{ kind?: string; fingerprint?: string }>) {
      // Every row claim of the write, as DynamoDB checks each condition (004: income rows now
      // share their month's TOTAL item, so they are saved several per write).
      const rowClaims = items.filter((i) => i.kind === "rowclaim" && i.fingerprint);
      if (rowClaims.some((c) => claims.has(c.fingerprint!))) {
        const err = new Error("cancelled") as Error & { name: string; CancellationReasons: unknown[] };
        err.name = "TransactionCanceledException";
        err.CancellationReasons = items.map((i) => (i.kind === "rowclaim" && claims.has(i.fingerprint!) ? { Code: "ConditionalCheckFailed" } : { Code: "None" }));
        throw err;
      }
      for (const c of rowClaims) claims.add(c.fingerprint!);
      txns.apply(items);
      ref.apply(items);
    },
  };
  const txnService = new TransactionService({ reference: ref, transactions: txns, store, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: (() => { let n = 0; return () => `t-${++n}`; })() });
  const pipeline = new IngestPipeline({ ingestion, reference: ref, raw, transactions: txnService, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
  return { ref, txns, ingestion, raw, pipeline, claims };
}

async function startImport(ctx: ReturnType<typeof setup>, importId: string, accountId: string, file: string, hash = file) {
  ctx.raw.put(`imports/${USER}/${importId}.csv`, sampleBytes(file));
  await ctx.ingestion.putImport(USER, { id: importId, accountId, fileHash: hash, fileName: file, status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
  return ctx.pipeline.processCsv(USER, importId);
}

describe("IngestPipeline.processCsv (01-S02)", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it("imports the BAC sample: 65 rows, 58 transfers, totals match", async () => {
    const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(job.status).toBe("DONE");
    expect(job.imported).toBe(65);
    expect(job.transfers).toBe(58);
    expect(job.skipped).toBe(0);
    expect(job.checksum?.ok).toBe(true);
    expect(ctx.ingestion.fileStatus.get(ctx.ingestion.key(USER, "bac-statement-usd.csv"))).toBe("DONE");
  });

  it("updates the account counter once by the number of saved rows", async () => {
    await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect((await ctx.ref.getAccount(USER, BAC_USD))!.transactionCount).toBe(65);
  });

  it("skips rows already saved when the same file is re-run (already imported)", async () => {
    await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    const again = await startImport(ctx, "imp-2", BAC_USD, "bac-statement-usd.csv");
    expect(again.imported).toBe(0);
    expect(again.skipped).toBe(65);
    expect((await ctx.ref.getAccount(USER, BAC_USD))!.transactionCount).toBe(65);
  });

  it("refuses a file that is not a supported statement and records nothing", async () => {
    ctx.raw.put(`imports/${USER}/imp-x.csv`, new Uint8Array(Buffer.from("just,some,random\n1,2,3\n")));
    await ctx.ingestion.putImport(USER, { id: "imp-x", accountId: BAC_USD, fileHash: "x", fileName: "x.csv", status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await ctx.pipeline.processCsv(USER, "imp-x");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toContain("not a BAC or Banco Nacional statement");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
    expect(ctx.ingestion.fileStatus.get(ctx.ingestion.key(USER, "x"))).toBe("FAILED");
  });

  it("refuses a statement whose bank differs from the account's", async () => {
    const job = await startImport(ctx, "imp-1", "bn-usd", "bac-statement-usd.csv");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("This is a BAC statement, but the account BN dólares is at Banco Nacional.");
  });

  it("names Banco Nacional in full when a BN statement goes to a BAC account (bank-formats.md)", async () => {
    const job = await startImport(ctx, "imp-1", "bac-crc", "bn-statement-usd.csv");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("This is a Banco Nacional statement, but the account BAC colones is at BAC.");
  });

  it("refuses a statement whose currency differs from the account's", async () => {
    const job = await startImport(ctx, "imp-1", "bac-crc", "bac-statement-usd.csv");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toMatch(/USD.*CRC/);
  });
});

describe("IngestPipeline.processCsv — deleted rows (01-S10, FR-036)", () => {
  it("does not re-import a row whose transaction was deleted (its claim stays)", async () => {
    const ctx = setup();
    await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    // Delete every saved transaction, but keep the ROWFP claims (what delete does).
    ctx.txns.items.get(USER)!.clear();
    const again = await startImport(ctx, "imp-2", BAC_USD, "bac-statement-usd.csv");
    expect(again.imported).toBe(0);
    expect(again.skipped).toBe(65);
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });

  describe("throughput (research R10, SC-004)", () => {
    let ctx: ReturnType<typeof setup>;
    beforeEach(() => {
      ctx = setup();
    });

    it("loads the account's nearby transactions once for the whole statement", async () => {
      let calls = 0;
      const findNear = ctx.txns.findNear.bind(ctx.txns);
      ctx.txns.findNear = async (...args: Parameters<typeof findNear>) => { calls += 1; return findNear(...args); };
      await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
      expect(calls).toBe(1);
    });

    // 005 research R7: every row of a file adds to its CURRENCY item, so any two of its writes
    // share an item and the writer runs them one at a time (busy keys); 16 is the most it allows.
    it("never runs two writes that share a rollup item at once (16 at most)", async () => {
      const pipelineStore = (ctx.pipeline as any).deps.transactions.store;
      const write = pipelineStore.transactWrite.bind(pipelineStore);
      let inFlight = 0;
      let peak = 0;
      pipelineStore.transactWrite = async (items: unknown[]) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 2));
        try { return await write(items); } finally { inFlight -= 1; }
      };
      const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
      expect(job.imported).toBe(65);
      expect(peak).toBe(1);
    });

    it("matches each existing transaction to at most one row (research R3)", async () => {
      // Two rows of the sample share 05/10/2026 and $11.11; one alert for that amount exists.
      ctx.txns.seed(USER, { id: "alert-1", accountId: BAC_USD, localDate: "2026-10-05", direction: "out", kind: "purchase", currency: "USD", amountMinor: 1111, sources: ["gmail"], sourceRefs: { gmail: "m1" }, userSetFields: [], declinedDuplicateIds: [], version: 1, createdAt: "2026-10-05T12:00:00Z" } as never);
      const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
      expect(job.imported).toBe(65);
      expect(job.merged).toBe(1);
      const kept = await ctx.txns.get(USER, "alert-1");
      expect(kept?.sources).toEqual(["gmail", "csv"]);
    });
  });
});

describe("IngestPipeline.processCsv — status and interruptions (T150, FR-017)", () => {
  it("marks the job and its file PROCESSING when it starts", async () => {
    const ctx = setup();
    const seen: string[] = [];
    const update = ctx.ingestion.updateImport.bind(ctx.ingestion);
    ctx.ingestion.updateImport = async (u, job) => { seen.push(job.status); return update(u, job); };
    const fileSeen: string[] = [];
    const setFile = ctx.ingestion.setFileStatus.bind(ctx.ingestion);
    ctx.ingestion.setFileStatus = async (u, sha, status) => { fileSeen.push(status); return setFile(u, sha, status); };
    await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(seen).toEqual(["PROCESSING", "DONE"]);
    expect(fileSeen).toEqual(["PROCESSING", "DONE"]);
  });

  it("marks the job and its file FAILED with a reason when a write throws, and does not throw", async () => {
    const ctx = setup();
    let writes = 0;
    const original = (ctx.pipeline as any).deps.transactions.store;
    (ctx.pipeline as any).deps.transactions.store = {
      async transactWrite(items: unknown[]) {
        writes += 1;
        // 005 research R7: the excluded rows now share writes, so the file takes fewer of them.
        if (writes === 3) throw new Error("ProvisionedThroughputExceededException");
        return original.transactWrite(items);
      },
    };
    const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("The import stopped before it finished. Import the file again; rows already saved are skipped.");
    expect((await ctx.ingestion.getImport(USER, "imp-1"))!.status).toBe("FAILED");
    expect(ctx.ingestion.fileStatus.get(ctx.ingestion.key(USER, "bac-statement-usd.csv"))).toBe("FAILED");
  });

  it("marks the import FAILED with 001's message when its CSV is missing (006 research R3: getObject throws MissingObjectError)", async () => {
    const ctx = setup();
    ctx.raw.getObject = async (key: string) => { throw new MissingObjectError(key); };
    await ctx.ingestion.putImport(USER, { id: "imp-9", accountId: BAC_USD, fileHash: "gone", fileName: "gone.csv", status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await ctx.pipeline.processCsv(USER, "imp-9");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("The import stopped before it finished. Import the file again; rows already saved are skipped.");
    expect(ctx.ingestion.fileStatus.get(ctx.ingestion.key(USER, "gone"))).toBe("FAILED");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });
});

describe("IngestPipeline.processCsv — columns (T152, FR-013, US4/AC9)", () => {
  it("refuses a BAC statement whose detail header differs from the template, recording nothing", async () => {
    const ctx = setup();
    const text = Buffer.from(sampleBytes("bac-statement-usd.csv")).toString("latin1").replace(/Balance de Transacci.n/, "Saldo");
    ctx.raw.put(`imports/${USER}/imp-c.csv`, new Uint8Array(Buffer.from(text, "latin1")));
    await ctx.ingestion.putImport(USER, { id: "imp-c", accountId: BAC_USD, fileHash: "c", fileName: "c.csv", status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await ctx.pipeline.processCsv(USER, "imp-c");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("The statement's columns are not the expected ones for BAC.");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });
});

describe("IngestPipeline.processCsv — totals with rows already imported (T164, FR-018, US4/AC7, US4/AC11)", () => {
  it("counts rows skipped as already imported in the totals, so a re-run does not report a mismatch", async () => {
    const ctx = setup();
    await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    const again = await startImport(ctx, "imp-2", BAC_USD, "bac-statement-usd.csv");
    expect(again.skipped).toBe(65);
    expect(again.checksum).toMatchObject({ ok: true, actualOutMinor: 203243, actualInMinor: 191367 });
  });
});

describe("IngestPipeline.processCsv — counter after an error (T166, FR-004)", () => {
  it("adds the rows saved before the error to the account counter, and stops writing after it", async () => {
    const ctx = setup();
    let writes = 0;
    const original = (ctx.pipeline as any).deps.transactions.store;
    (ctx.pipeline as any).deps.transactions.store = {
      async transactWrite(items: unknown[]) {
        writes += 1;
        if (writes === 3) throw new Error("ProvisionedThroughputExceededException");
        return original.transactWrite(items);
      },
    };
    const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(job.status).toBe("FAILED");
    const saved = ctx.txns.items.get(USER)!.size;
    expect(saved).toBeGreaterThan(0);
    expect(saved).toBeLessThan(65);
    expect((await ctx.ref.getAccount(USER, BAC_USD))!.transactionCount).toBe(saved);
  });
});

describe("IngestPipeline.processCsv — BAC debit and credit counts (T167, FR-012)", () => {
  it("compares the Total line's counts as well as its sums", async () => {
    const ctx = setup();
    const ok = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(ok.checksum).toMatchObject({ ok: true, expectedOutCount: 61, actualOutCount: 61, expectedInCount: 4, actualInCount: 4 });

    const other = setup();
    const text = Buffer.from(sampleBytes("bac-statement-usd.csv")).toString("latin1").replace("Total, 61, 2032.43, 4, 1913.67", "Total, 60, 2032.43, 4, 1913.67");
    expect(text).toContain("Total, 60,");
    other.raw.put(`imports/${USER}/imp-n.csv`, new Uint8Array(Buffer.from(text, "latin1")));
    await other.ingestion.putImport(USER, { id: "imp-n", accountId: BAC_USD, fileHash: "n", fileName: "n.csv", status: "UPLOADING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await other.pipeline.processCsv(USER, "imp-n");
    expect(job.status).toBe("DONE");
    expect(job.checksum).toMatchObject({ ok: false, expectedOutCount: 60, actualOutCount: 61 });
  });
});

describe("IngestPipeline.processCsv with the user's rules (02-S03, research R3)", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(async () => {
    ctx = setup();
    await ctx.ref.putRule(USER, { merchantKey: "sinpe movil gasolina", categoryId: "fuel", tagIds: ["car"], updatedAt: "x" });
    await ctx.ref.putRule(USER, { merchantKey: "dtr inversiones hapi vt", tagIds: [], kind: "transfer", updatedAt: "x" });
    // Another user's rule for a merchant of the same statement is never applied (FR-025).
    await ctx.ref.putRule("user-2", { merchantKey: "pago liberty móvil movistar", categoryId: "phone-internet", tagIds: [], updatedAt: "x" });
    ctx.ref.listRulesCalls = 0;
  });

  const byRef = async () => new Map([...ctx.txns.items.get(USER)!.values()].map((t) => [t.statementRef, t]));

  it("loads the importing user's rules with one query per import", async () => {
    await startImport(ctx, "imp-r", BAC_USD, "bac-statement-usd.csv");
    expect(ctx.ref.listRulesCalls).toBe(1);
  });

  it("files a covered row with the rule's category, tags, and kind, and it is not waiting (S5.1)", async () => {
    await startImport(ctx, "imp-r", BAC_USD, "bac-statement-usd.csv");
    const rows = await byRef();
    expect(rows.get("958480982")).toMatchObject({ categoryId: "fuel", tagIds: ["car"], categorizedBy: "rule", kind: "sinpe_sent", merchantKey: "sinpe movil gasolina" });
    expect(rows.get("958480982")!.uncatPK).toBeUndefined();
    expect(rows.get("666456850")).toMatchObject({ kind: "transfer" });
    expect(rows.get("666456850")!.categoryId).toBeUndefined();
    expect(rows.get("666456850")!.uncatPK).toBeUndefined();
  });

  it("leaves an uncovered row uncategorized and waiting, with no fallback (S5.2)", async () => {
    await startImport(ctx, "imp-r", BAC_USD, "bac-statement-usd.csv");
    const liberty = (await byRef()).get("951570525")!;
    expect(liberty.categoryId).toBeUndefined();
    expect(liberty.uncatPK).toBe(`USER#${USER}`);
  });

  it("categorizes in the parse step, so the row given to the save already carries it (before the duplicate check)", async () => {
    const seen: { merchantRaw: string; categoryId?: string }[] = [];
    const svc = (ctx.pipeline as unknown as { deps: { transactions: { saveMatched: (...a: unknown[]) => Promise<unknown>; saveBatch: (...a: unknown[]) => Promise<unknown> } } }).deps.transactions;
    const original = svc.saveMatched.bind(svc);
    svc.saveMatched = async (...args: unknown[]) => {
      seen.push(args[1] as { merchantRaw: string; categoryId?: string });
      return original(...args);
    };
    // A rule-filed row may be saved in a batch (research R8).
    const originalBatch = svc.saveBatch.bind(svc);
    svc.saveBatch = async (...args: unknown[]) => {
      for (const r of args[1] as { parsed: { merchantRaw: string; categoryId?: string } }[]) seen.push(r.parsed);
      return originalBatch(...args);
    };
    await startImport(ctx, "imp-r", BAC_USD, "bac-statement-usd.csv");
    expect(seen.find((p) => p.merchantRaw.startsWith("SINPE MOVIL Gasolina"))?.categoryId).toBe("fuel");
  });
});

// 005 T041: an account holding the other currency neither refuses nor converts an import
// (S3.6, S3.7, FR-017).
describe("IngestPipeline.processCsv into an account holding both currencies (005 S3.6, S3.7)", () => {
  it("records the 65 dollar rows on BAC dólares, which holds a ₡2,000 entry, unconverted", async () => {
    const ctx = setup();
    ctx.txns.seed(USER, { id: "crc-entry", accountId: BAC_USD, localDate: "2026-10-02", direction: "out", kind: "purchase", currency: "CRC", amountMinor: 200000, merchantRaw: "SODA", sources: ["manual"], sourceRefs: {}, userSetFields: ["merchantRaw"], declinedDuplicateIds: [], version: 1, createdAt: "2026-10-02T12:00:00Z" } as never);
    const job = await startImport(ctx, "imp-1", BAC_USD, "bac-statement-usd.csv");
    expect(job).toMatchObject({ status: "DONE", imported: 65, merged: 0 });
    const onAccount = [...ctx.txns.items.get(USER)!.values()].filter((t) => t.accountId === BAC_USD);
    expect(onAccount).toHaveLength(66);
    expect(onAccount.filter((t) => t.currency === "USD")).toHaveLength(65);
    expect(onAccount.filter((t) => t.currency === "CRC")).toEqual([expect.objectContaining({ id: "crc-entry", amountMinor: 200000 })]);
    const usdOut = onAccount.filter((t) => t.currency === "USD" && t.direction === "out").reduce((n, t) => n + t.amountMinor, 0);
    expect(usdOut).toBe(203243);
  });

  it("refuses a BAC statement in EUR whole, with the reason", async () => {
    const ctx = setup();
    const text = Buffer.from(sampleBytes("bac-statement-usd.csv")).toString("latin1").replace(", USD, ", ", EUR, ");
    ctx.raw.put(`imports/${USER}/imp-eur.csv`, new Uint8Array(Buffer.from(text, "latin1")));
    await ctx.ingestion.putImport(USER, { id: "imp-eur", accountId: BAC_USD, fileHash: "eur", fileName: "eur.csv", status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await ctx.pipeline.processCsv(USER, "imp-eur");
    expect(job.status).toBe("FAILED");
    expect(job.failureReason).toBe("This statement is in EUR, but the account BAC dólares is in USD.");
    expect(ctx.txns.items.get(USER)?.size ?? 0).toBe(0);
  });
});
