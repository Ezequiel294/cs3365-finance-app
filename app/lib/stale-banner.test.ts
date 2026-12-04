import { describe, expect, it } from "vitest";
import { staleNotice } from "./stale-banner";

const base = { id: "c1", status: "active", tokenPrefix: "abc123", createdAt: "2026-10-01T00:00:00Z" };

describe("staleNotice (01-S09)", () => {
  it("returns a notice for the stale connection with its last-contact date", () => {
    const notice = staleNotice([{ connection: { ...base, lastSeenAt: "2026-10-29T15:00:00Z" }, stale: true }]);
    expect(notice).toBe("Bank emails stopped arriving on Oct 29.");
  });

  it("returns null when no connection is stale", () => {
    expect(staleNotice([{ connection: base, stale: false }])).toBeNull();
    expect(staleNotice([])).toBeNull();
  });

  it("picks the stale one among several", () => {
    const notice = staleNotice([
      { connection: { ...base, id: "old", status: "revoked" }, stale: false },
      { connection: { ...base, id: "c2", lastSeenAt: "2026-11-02T12:00:00Z" }, stale: true },
    ]);
    expect(notice).toBe("Bank emails stopped arriving on Nov 2.");
  });

  it("gives no notice once a stopped connection is disconnected (006 EC: the stopped notice disappears)", () => {
    const stopped = { connection: { ...base, lastSeenAt: "2026-10-29T15:00:00Z" }, stale: true };
    expect(staleNotice([stopped])).not.toBeNull();
    // A list read while the disconnection completed can still carry the stale flag.
    expect(staleNotice([{ ...stopped, connection: { ...stopped.connection, status: "revoked", revokedAt: "2026-12-03T20:00:00Z" } }])).toBeNull();
    expect(staleNotice([{ connection: { ...stopped.connection, status: "revoked" }, stale: false }])).toBeNull();
  });
});
