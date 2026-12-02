import { beforeEach, describe, expect, it } from "vitest";
import { DuplicateMatcher } from "../../../src/ingest/duplicate-matcher";
import { FakeTransactions, transaction } from "../../helpers/fake-transactions";
import type { ParsedTransaction } from "../../../src/ingest/types";

const USER = "user-1";
let txns: FakeTransactions;
let matcher: DuplicateMatcher;

function candidate(over: Partial<ParsedTransaction> = {}): ParsedTransaction {
  return { accountId: "acc-1", localDate: "2026-11-10", direction: "out", kind: "purchase", currency: "CRC", amountMinor: 200000, merchantRaw: "FM ESC", source: "csv", sourceRef: "r1", ...over };
}

beforeEach(() => {
  txns = new FakeTransactions();
  matcher = new DuplicateMatcher(txns);
});

describe("DuplicateMatcher (research R3, R4)", () => {
  it("matches a statement row exactly to an existing alert (same account, currency, amount, date)", async () => {
    txns.seed(USER, transaction({ id: "e1", localDate: "2026-11-10", amountMinor: 200000, sources: ["gmail"] }));
    const m = await matcher.findMatch(USER, candidate({ source: "csv" }));
    expect(m.type).toBe("exact");
    expect(m.existing?.id).toBe("e1");
  });

  it("does not match two statement rows (same csv source)", async () => {
    txns.seed(USER, transaction({ id: "e1", localDate: "2026-11-10", amountMinor: 200000, sources: ["csv"] }));
    const m = await matcher.findMatch(USER, candidate({ source: "csv" }));
    expect(m.type).toBe("none");
  });

  it("flags a near match up to 3 days apart from a different route", async () => {
    txns.seed(USER, transaction({ id: "e1", localDate: "2026-11-08", amountMinor: 200000, sources: ["manual"] }));
    const m = await matcher.findMatch(USER, candidate({ source: "gmail", localDate: "2026-11-10" }));
    expect(m.type).toBe("near");
    expect(m.existing?.id).toBe("e1");
  });

  it("does not flag beyond 3 days apart", async () => {
    txns.seed(USER, transaction({ id: "e1", localDate: "2026-11-05", amountMinor: 200000, sources: ["manual"] }));
    const m = await matcher.findMatch(USER, candidate({ source: "gmail", localDate: "2026-11-10" }));
    expect(m.type).toBe("none");
  });

  it("skips a pair the user declined", async () => {
    txns.seed(USER, transaction({ id: "e1", localDate: "2026-11-09", amountMinor: 200000, sources: ["manual"], declinedDuplicateIds: ["cand"] }));
    const m = await matcher.findMatch(USER, candidate({ source: "gmail", id: "cand" } as never));
    expect(m.type).toBe("none");
  });
});
