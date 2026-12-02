import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Rule } from "@shared/types";
import { IngestPipeline } from "../../src/ingest/ingest-pipeline";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { FakeIngestion } from "../helpers/fake-ingestion";
import { FakeRawStore } from "../helpers/fake-raw-store";
import { account, FakeReference } from "../helpers/fake-reference";
import { FakeTransactions } from "../helpers/fake-transactions";

const SAMPLES = join(__dirname, "..", "..", "..", "docs", "samples");
const USER = "user-1";
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };

// A fixed rule set over merchants of both samples (SC-004).
const RULES: Rule[] = [
  { merchantKey: "sinpe movil gasolina", categoryId: "fuel", tagIds: ["car"], updatedAt: "x" },
  { merchantKey: "pago liberty móvil movistar", categoryId: "phone-internet", tagIds: [], updatedAt: "x" },
  { merchantKey: "dtr inversiones hapi vt", tagIds: [], kind: "transfer", updatedAt: "x" },
  { merchantKey: "abogado", categoryId: "other", tagIds: ["legal"], updatedAt: "x" },
  { merchantKey: "pago spay", categoryId: "subscriptions", tagIds: [], updatedAt: "x" },
  { merchantKey: "intereses", categoryId: "income-interest", tagIds: [], updatedAt: "x" },
];

async function importBoth() {
  const ref = new FakeReference();
  ref.seed(
    USER,
    account({ id: "bac-usd", name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [] }),
    account({ id: "bac-crc", name: "BAC colones", bank: "BAC", currency: "CRC", iban: "CR00010200000123456781", cardLast4s: ["1111"] }),
    account({ id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", iban: undefined, cardLast4s: [] }),
  );
  for (const r of RULES) await ref.putRule(USER, r);
  const txns = new FakeTransactions();
  const aggs = new FakeAggregates();
  const ingestion = new FakeIngestion();
  const raw = new FakeRawStore();
  const store = { async transactWrite(items: unknown[]) { txns.apply(items); ref.apply(items); aggs.apply(items); } };
  const service = new TransactionService({ reference: ref, transactions: txns, store, aggregates: aggs, clock, newId: (() => { let n = 0; return () => `t-${String(++n).padStart(4, "0")}`; })() });
  const pipeline = new IngestPipeline({ ingestion, reference: ref, raw, transactions: service, clock });
  for (const [id, acc, file] of [["i1", "bac-usd", "bac-statement-usd.csv"], ["i2", "bn-usd", "bn-statement-usd.csv"]] as const) {
    raw.put(`imports/${USER}/${id}.csv`, new Uint8Array(readFileSync(join(SAMPLES, file))));
    await ingestion.putImport(USER, { id, accountId: acc, fileHash: file, fileName: file, status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    const job = await pipeline.processCsv(USER, id);
    expect(job.status).toBe("DONE");
  }
  const all = [...txns.items.get(USER)!.values()];
  return { all, txns, aggs };
}

const summary = (all: Awaited<ReturnType<typeof importBoth>>["all"]) =>
  all.map((t) => `${t.accountId}|${t.statementRef}|${t.categoryId ?? "-"}|${(t.tagIds ?? []).join(",")}|${t.kind}|${t.categorizedBy ?? "-"}|${t.uncatPK ? "waiting" : "-"}`).sort();

describe("categorized re-import of the statement samples (SC-004, S3.6)", () => {
  it("gives identical categories, tags, and kinds on every run", async () => {
    const first = await importBoth();
    const second = await importBoth();
    expect(summary(second.all)).toEqual(summary(first.all));
    expect(first.all).toHaveLength(65 + 5);
    // The rules did file something, so the comparison is not of empty results.
    expect(first.all.filter((t) => t.categorizedBy === "rule").length).toBeGreaterThan(0);
  });

  it("never leaves the BAC sample's 58 transfers waiting", async () => {
    const { all } = await importBoth();
    const transfers = all.filter((t) => t.accountId === "bac-usd" && t.kind === "transfer");
    expect(transfers.length).toBeGreaterThanOrEqual(58);
    expect(transfers.every((t) => !t.uncatPK)).toBe(true);
  });

  it("keeps the review list equal to the uncategorized counted rows (SC-006)", async () => {
    const { all, txns } = await importBoth();
    const waiting = all.filter((t) => !t.categoryId && t.kind !== "transfer" && t.kind !== "card_payment").map((t) => t.id).sort();
    expect((await txns.listUncategorized(USER)).map((t) => t.id).sort()).toEqual(waiting);
  });
});
