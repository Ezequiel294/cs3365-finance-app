import { describe, expect, it } from "vitest";
import type { Rule } from "@shared/types";
import { generateStatement } from "../../../scripts/generate-statement";
import { IngestPipeline } from "../../../src/ingest/ingest-pipeline";
import { deltaKey, isMonthDelta, RollupPlanner, type RollupDelta } from "../../../src/rollups/rollup-planner";
import { TransactionService } from "../../../src/services/transaction-service";
import { FakeAggregates } from "../../helpers/fake-aggregates";
import { FakeIngestion } from "../../helpers/fake-ingestion";
import { FakeRawStore } from "../../helpers/fake-raw-store";
import { account, FakeReference } from "../../helpers/fake-reference";
import { FakeTransactions } from "../../helpers/fake-transactions";

/**
 * Research R8 revision (T093): rule-filed rows of one category and month must not be written
 * at the same moment, or DynamoDB cancels them with TransactionConflict. The fake store
 * behaves like DynamoDB: a write that touches a rollup item another write in flight is
 * changing is cancelled, a write over 100 items is refused, and an existing row claim
 * cancels the whole write.
 */
const USER = "user-1";
const MERCHANTS = ["SODA LA ESQUINA", "FARMACIA FISCHEL", "GASOLINERA DELTA", "LIBRERIA LEHMANN"];
const RULES: Rule[] = [
  { merchantKey: "soda la esquina", categoryId: "eating-out", tagIds: ["perf"], updatedAt: "x" },
  { merchantKey: "farmacia fischel", categoryId: "health", tagIds: ["perf"], updatedAt: "x" },
  { merchantKey: "gasolinera delta", categoryId: "fuel", tagIds: ["perf"], updatedAt: "x" },
];
const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };

type Item = { kind?: string; fingerprint?: string; userId?: string; delta?: { month: string; dimension: string; dimensionId: string; currency: string } };

function setup() {
  const ref = new FakeReference();
  ref.seed(USER, account({ id: "bac-usd", name: "BAC dólares", bank: "BAC", currency: "USD", iban: "CR00010200001234567890", cardLast4s: [] }));
  const txns = new FakeTransactions();
  const aggs = new FakeAggregates();
  const ingestion = new FakeIngestion();
  const raw = new FakeRawStore();
  const claims = new Set<string>();
  const inFlight = new Map<string, number>();
  const stats = { writes: 0, conflicts: 0, maxItems: 0 };
  const cancel = (items: Item[], code: (i: Item) => string) => {
    const err = new Error("cancelled") as Error & { name: string; CancellationReasons: unknown[] };
    err.name = "TransactionCanceledException";
    err.CancellationReasons = items.map((i) => ({ Code: code(i) }));
    return err;
  };
  const store = {
    async transactWrite(items: Item[]) {
      stats.writes += 1;
      stats.maxItems = Math.max(stats.maxItems, items.length);
      if (items.length > 100) throw Object.assign(new Error("Member must have length less than or equal to 100"), { name: "ValidationException" });
      // 003: spending slices are items of their own, keyed like their SK.
      const keys = items.filter((i) => i.kind === "add").map((i) => deltaKey(i.delta as unknown as RollupDelta));
      if (keys.some((k) => inFlight.get(k))) {
        stats.conflicts += 1;
        throw cancel(items, (i) => (i.kind === "add" ? "TransactionConflict" : "None"));
      }
      const fps = items.filter((i) => i.kind === "rowclaim").map((i) => i.fingerprint!);
      if (fps.some((f) => claims.has(f))) throw cancel(items, (i) => (i.kind === "rowclaim" && claims.has(i.fingerprint!) ? "ConditionalCheckFailed" : "None"));
      for (const k of keys) inFlight.set(k, (inFlight.get(k) ?? 0) + 1);
      try {
        await new Promise((r) => setTimeout(r, 1));
        for (const f of fps) claims.add(f);
        txns.apply(items);
        ref.apply(items);
        aggs.apply(items);
      } finally {
        for (const k of keys) inFlight.set(k, inFlight.get(k)! - 1);
      }
    },
  };
  let n = 0;
  const service = new TransactionService({ reference: ref, transactions: txns, aggregates: aggs, store, clock, sleep: async () => {}, newId: () => `t-${String(++n).padStart(5, "0")}` });
  const pipeline = new IngestPipeline({ ingestion, reference: ref, raw, transactions: service, clock });
  const run = async (id: string, bytes: Uint8Array) => {
    raw.put(`imports/${USER}/${id}.csv`, bytes);
    await ingestion.putImport(USER, { id, accountId: "bac-usd", fileHash: id, fileName: `${id}.csv`, status: "PROCESSING", imported: 0, transfers: 0, merged: 0, skipped: 0, rowErrors: [] } as never);
    return pipeline.processCsv(USER, id);
  };
  return { ref, txns, aggs, stats, run };
}

describe("IngestPipeline.processCsv writes rule-filed rows without rollup conflicts (research R8, T093)", () => {
  const bytes = new Uint8Array(generateStatement({ rows: 600, merchants: MERCHANTS }));

  it("imports every row, with no TransactionConflict and fewer writes than rows", async () => {
    const ctx = setup();
    for (const r of RULES) await ctx.ref.putRule(USER, r);
    const job = await ctx.run("imp-1", bytes);
    expect(job).toMatchObject({ status: "DONE", imported: 600, skipped: 0 });
    expect(ctx.stats.conflicts).toBe(0);
    expect(ctx.stats.maxItems).toBeLessThanOrEqual(100);
    // 450 rule-filed rows in batches, 150 waiting rows one by one.
    expect(ctx.stats.writes).toBeLessThan(150 + 450 / 10);
    const all = [...ctx.txns.items.get(USER)!.values()];
    expect(all.filter((t) => t.categorizedBy === "rule")).toHaveLength(450);
    expect(all.filter((t) => t.uncatPK)).toHaveLength(150);
    // The totals equal the sum of the rows filed there.
    for (const cat of ["eating-out", "health", "fuel"]) {
      const rows = all.filter((t) => t.categoryId === cat);
      const [expected] = RollupPlanner.plan(undefined, rows).filter(isMonthDelta).filter((d) => d.dimension === "CAT");
      expect(ctx.aggs.get(USER, "2026-10", "CAT", cat, "USD")).toEqual({ expenseMinor: expected.expenseMinor, incomeMinor: expected.incomeMinor, count: expected.count });
    }
    expect(ctx.aggs.get(USER, "2026-10", "TAG", "perf", "USD").count).toBe(450);
  });

  it("writes a batch again row by row when some of its rows were imported before", async () => {
    const ctx = setup();
    for (const r of RULES) await ctx.ref.putRule(USER, r);
    // The same rows arrive again in a later file (another hash), so every batch is refused.
    const firstJob = await ctx.run("imp-1", bytes);
    expect(firstJob.imported).toBe(600);
    const again = await ctx.run("imp-2", bytes);
    expect(again).toMatchObject({ status: "DONE", imported: 0, skipped: 600 });
    expect(ctx.stats.conflicts).toBe(0);
    expect(ctx.aggs.get(USER, "2026-10", "TAG", "perf", "USD").count).toBe(450);
  });
});
