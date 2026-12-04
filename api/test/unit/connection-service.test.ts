import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../src/errors";
import { AppLogger } from "../../src/logger";
import { ConnectionService } from "../../src/services/connection-service";

const USER = "user-1";

/** In-memory Ingestion store for connections and tokens. */
class FakeConn {
  connections = new Map<string, any>();
  tokens = new Map<string, { userId: string; connectionId: string }>();

  async listConnections(userId: string) {
    return [...this.connections.values()].filter((c) => c.userId === USER || userId === USER).map((c) => ({ ...c }));
  }
  async getToken(hash: string) {
    return this.tokens.get(hash);
  }
  writeCalls = 0;
  async writeConnections(_userId: string, writes: { connection: any; putToken?: { hash: string; userId: string; connectionId: string }; deleteTokenHash?: string }[]) {
    this.writeCalls += 1;
    for (const w of writes) await this.apply(w.connection, w.putToken, w.deleteTokenHash);
  }
  async writeConnection(connection: any, putToken?: { hash: string; userId: string; connectionId: string }, deleteTokenHash?: string) {
    events.push("write");
    if (this.failWrite) throw new Error("TransactionCanceledException");
    this.writeCalls += 1;
    await this.apply(connection, putToken, deleteTokenHash);
  }
  async apply(connection: any, putToken?: { hash: string; userId: string; connectionId: string }, deleteTokenHash?: string) {
    this.connections.set(connection.id, { ...connection, userId: USER });
    if (deleteTokenHash) this.tokens.delete(deleteTokenHash);
    if (putToken) this.tokens.set(putToken.hash, { userId: putToken.userId, connectionId: putToken.connectionId });
  }
  async touchConnection(userId: string, connectionId: string, at: string) {
    const c = this.connections.get(connectionId);
    if (c) {
      c.lastSeenAt = at;
      if (c.status === "pending") c.status = "active";
    }
  }
  /** UNPARSED# entries of the user (006); `stuck` ones are never deleted. */
  unparsed = new Map<string, { stuck?: boolean }>();
  failWrite = false;
  failUnparsedQuery = false;
  async deleteUnparsedAll(_userId: string) {
    events.push("deleteUnparsedAll");
    if (this.failUnparsedQuery) throw new Error("ProvisionedThroughputExceededException");
    for (const [k, v] of this.unparsed) if (!v.stuck) this.unparsed.delete(k);
    return [...this.unparsed.values()].length;
  }
  async countUnparsed(_userId: string) {
    if (this.failUnparsedQuery) throw new Error("ProvisionedThroughputExceededException");
    return this.unparsed.size;
  }
  // helper for tests
  tokenHashFor(connId: string) {
    for (const [h, t] of this.tokens) if (t.connectionId === connId) return h;
    return undefined;
  }
}

/** The raw-ingest bucket of one user (006): key → LastModified. */
class FakeRaw {
  objects = new Map<string, string>();
  failDelete = new Set<string>();
  failList = false;
  calls = 0;
  afterList?: () => void;
  async listRawEmails(userId: string) {
    this.calls += 1;
    events.push("list");
    if (this.failList) throw new Error("AccessDenied");
    const listed = [...this.objects].filter(([k]) => k.startsWith(`raw/${userId}/`)).map(([key, lastModified]) => ({ key, lastModified }));
    this.afterList?.();
    return listed;
  }
  async deleteObjects(keys: string[]) {
    this.calls += 1;
    events.push("deleteObjects");
    const failed = keys.filter((k) => this.failDelete.has(k));
    for (const k of keys) if (!this.failDelete.has(k)) this.objects.delete(k);
    return failed;
  }
}

let events: string[];
let store: FakeConn;
let raw: FakeRaw;
let logLines: string[];
let service: ConnectionService;
let now: Date;

beforeEach(() => {
  events = [];
  store = new FakeConn();
  raw = new FakeRaw();
  logLines = [];
  const line = (m: string, ...e: unknown[]) => logLines.push(JSON.stringify([m, ...e]));
  now = new Date("2026-12-01T18:00:00Z");
  let n = 0;
  service = new ConnectionService({
    ingestion: store as never,
    raw: raw as never,
    logger: new AppLogger({ info: line, warn: line, error: line, debug: line }),
    senders: () => ["notificacionbac@baccredomatic.cr", "bncontacto@bncr.fi.cr"],
    clock: { now: () => now, today: () => "2026-12-01" },
    newId: () => `conn-${++n}`,
    newToken: (() => { let k = 0; return () => `tok-${++k}`; })(),
  });
});

describe("ConnectionService (01-S08, research R8)", () => {
  it("createGmail returns the key once and stores only its hash", async () => {
    const setup = await service.createGmail(USER);
    expect(setup.token).toBe("tok-1");
    expect(setup.script).toContain("INGEST_TOKEN");
    expect([...store.tokens.values()]).toHaveLength(1);
    expect(store.tokens.has("tok-1")).toBe(false); // stored by hash, not the raw key
  });

  it("replaces any non-revoked connection and invalidates its key", async () => {
    const first = await service.createGmail(USER);
    const firstHash = store.tokenHashFor("conn-1");
    await service.createGmail(USER);
    expect(store.connections.get("conn-1").status).toBe("revoked");
    expect(firstHash && store.tokens.has(firstHash)).toBe(false);
    expect([...store.tokens.values()]).toHaveLength(1);
    void first;
  });

  it("authenticate accepts a valid key and moves pending → active, refusing unknown keys", async () => {
    const setup = await service.createGmail(USER);
    const auth = await service.authenticate(setup.token);
    expect(auth).toMatchObject({ userId: USER, connectionId: "conn-1" });
    expect(store.connections.get("conn-1").status).toBe("active");
    expect(store.connections.get("conn-1").lastSeenAt).toBe(now.toISOString());
    await expect(service.authenticate("nope")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("revoke invalidates the key at once", async () => {
    const setup = await service.createGmail(USER);
    await service.revoke(USER, "conn-1");
    expect(store.connections.get("conn-1").status).toBe("revoked");
    await expect(service.authenticate(setup.token)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rotate issues a new key, invalidates the old, and sets pending", async () => {
    const first = await service.createGmail(USER);
    const rotated = await service.rotate(USER, "conn-1");
    expect(rotated.token).not.toBe(first.token);
    await expect(service.authenticate(first.token)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await service.authenticate(rotated.token)).toMatchObject({ connectionId: "conn-1" });
    expect(store.connections.get("conn-1").status).toBe("active");
  });

  it("rotate refuses a revoked connection", async () => {
    await service.createGmail(USER);
    await service.revoke(USER, "conn-1");
    await expect(service.rotate(USER, "conn-1")).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("ConnectionService.list stale (01-S09, FR-031)", () => {
  const staleOf = async (id: string) => (await service.list(USER)).find((v) => v.connection.id === id)!.stale;

  it("marks an active connection stale only after more than 24 hours without contact", async () => {
    const setup = await service.createGmail(USER);
    await service.authenticate(setup.token); // first contact at 2026-12-01T18:00Z → active
    expect(await staleOf("conn-1")).toBe(false);
    now = new Date("2026-12-02T18:00:00Z"); // exactly 24 hours
    expect(await staleOf("conn-1")).toBe(false);
    now = new Date("2026-12-02T18:00:01Z"); // more than 24 hours
    expect(await staleOf("conn-1")).toBe(true);
  });

  it("never marks a pending or a revoked connection stale", async () => {
    await service.createGmail(USER); // pending, never contacted
    const second = await service.createGmail(USER); // conn-1 revoked, conn-2 pending
    await service.authenticate(second.token);
    await service.revoke(USER, "conn-2");
    now = new Date("2026-12-09T18:00:00Z");
    expect(await staleOf("conn-1")).toBe(false);
    expect(await staleOf("conn-2")).toBe(false);
    await service.createGmail(USER); // conn-3 pending for a week
    expect(await staleOf("conn-3")).toBe(false);
  });

  it("a heartbeat with no new email keeps the connection fresh for a week (scenario 2)", async () => {
    const setup = await service.createGmail(USER);
    await service.authenticate(setup.token);
    for (let day = 2; day <= 8; day++) {
      now = new Date(`2026-12-0${day}T17:00:00Z`);
      await service.heartbeat(setup.token);
      expect(await staleOf("conn-1")).toBe(false);
    }
  });
});

describe("ConnectionService.list fields (T158, contracts/api.md, Constitution VII)", () => {
  it("returns only id, status, tokenPrefix, lastSeenAt, createdAt, revokedAt; never tokenHash or userId", async () => {
    await service.createGmail(USER);
    const [view] = await service.list(USER);
    expect(Object.keys(view.connection).sort()).toEqual(["createdAt", "id", "status", "tokenPrefix"]);
    await service.createGmail(USER);
    const revoked = (await service.list(USER)).find((v) => v.connection.status === "revoked")!;
    expect(Object.keys(revoked.connection).sort()).toEqual(["createdAt", "id", "revokedAt", "status", "tokenPrefix"]);
  });
});

describe("ConnectionService unknown connections and one write (T173, T174)", () => {
  it("answers rotate and revoke of an unknown connection with NotFoundError (404)", async () => {
    await expect(service.rotate(USER, "nope")).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.revoke(USER, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("revokes the old connection and creates the new one in a single write (research R8, FR-019a)", async () => {
    await service.createGmail(USER);
    store.writeCalls = 0;
    await service.createGmail(USER);
    expect(store.writeCalls).toBe(1);
    expect(store.connections.get("conn-1").status).toBe("revoked");
    expect(store.connections.get("conn-2").status).toBe("pending");
  });
});

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();

describe("ConnectionService.revoke deletes the held emails after the key (006 research R2, R4)", () => {
  beforeEach(async () => {
    await service.createGmail(USER);
    raw.objects.set(`raw/${USER}/a.eml`, ago(27));
    raw.objects.set(`raw/${USER}/b.eml`, ago(1));
    raw.objects.set(`raw/${USER}/old.eml`, ago(31)); // past 30 days, not yet removed by lifecycle
    raw.objects.set("raw/user-2/x.eml", ago(1)); // another user's
    store.unparsed.set("UNPARSED#1", {});
    store.unparsed.set("UNPARSED#2", {});
    events = [];
  });

  it("writes the token delete and the revoked status before any bucket call (FR-007a)", async () => {
    await service.revoke(USER, "conn-1");
    expect(events[0]).toBe("write");
    expect(events.slice(1)).toEqual(["list", "deleteObjects", "deleteUnparsedAll"]);
  });

  it("deletes every object regardless of age and every UNPARSED# entry, and counts only the last 30 days (S1.5, FR-007)", async () => {
    const result = await service.revoke(USER, "conn-1");
    expect(result).toEqual({ deleted: 2, left: 0 });
    expect([...raw.objects.keys()]).toEqual(["raw/user-2/x.eml"]);
    expect(store.unparsed.size).toBe(0);
    expect(store.connections.get("conn-1")).toMatchObject({ status: "revoked", revokedAt: now.toISOString() });
  });

  it("reports a DeleteObjects error or an UNPARSED# entry left in left, and still resolves (EC, FR-007a)", async () => {
    raw.failDelete.add(`raw/${USER}/a.eml`);
    store.unparsed.set("UNPARSED#3", { stuck: true });
    const result = await service.revoke(USER, "conn-1");
    expect(result).toEqual({ deleted: 1, left: 2 });
    expect(store.connections.get("conn-1").status).toBe("revoked");
  });

  it("gives left: null when the listing fails, and the key is still refused", async () => {
    const setup = { token: "tok-1" };
    raw.failList = true;
    const result = await service.revoke(USER, "conn-1");
    expect(result).toEqual({ deleted: 0, left: null });
    await expect(service.authenticate(setup.token)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("throws and makes no bucket call when the token write fails, and changes nothing (EC, FR-011)", async () => {
    store.failWrite = true;
    await expect(service.revoke(USER, "conn-1")).rejects.toThrow();
    expect(raw.calls).toBe(0);
    expect(events).not.toContain("deleteUnparsedAll");
    expect(store.connections.get("conn-1").status).toBe("pending");
    expect(raw.objects.size).toBe(4);
  });

  it("refuses a second revoke with ConflictError and keeps revokedAt (EC, research R4)", async () => {
    await service.revoke(USER, "conn-1");
    const first = store.connections.get("conn-1").revokedAt;
    now = new Date(now.getTime() + 60_000);
    events = [];
    await expect(service.revoke(USER, "conn-1")).rejects.toBeInstanceOf(ConflictError);
    expect(store.connections.get("conn-1").revokedAt).toBe(first);
    expect(events).toEqual([]);
  });

  it("answers an unknown id with NotFoundError", async () => {
    await expect(service.revoke(USER, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses the old key after revoke, and after Connect Gmail accepts only the new one (S1.6, S1.7, FR-008, FR-009)", async () => {
    await service.revoke(USER, "conn-1");
    await expect(service.authenticate("tok-1")).rejects.toBeInstanceOf(UnauthorizedError);
    const second = await service.createGmail(USER);
    await expect(service.authenticate("tok-1")).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await service.authenticate(second.token)).toMatchObject({ connectionId: "conn-2" });
  });

  it("does not delete an email stored after the purge listed the prefix; the next count shows it (EC: email in flight, research R3)", async () => {
    raw.afterList = () => { raw.objects.set(`raw/${USER}/late.eml`, now.toISOString()); raw.afterList = undefined; };
    await service.revoke(USER, "conn-1");
    expect(raw.objects.has(`raw/${USER}/late.eml`)).toBe(true);
    expect(await service.heldEmails(USER)).toEqual({ count: 1, oldestReceivedAt: now.toISOString(), entries: 0 });
  });

  it("logs one line each for revoke and the purge, with counts and the connection id only (research R11)", async () => {
    await service.revoke(USER, "conn-1");
    expect(logLines.length).toBeGreaterThanOrEqual(1);
    expect(logLines.length).toBeLessThanOrEqual(2);
    for (const line of logLines) {
      const attributes = JSON.parse(line)[1] ?? {};
      for (const key of Object.keys(attributes)) expect(["connectionId", "deleted", "left"]).toContain(key);
      expect(line).not.toContain("raw/");
      expect(line).not.toContain(".eml");
      expect(line).not.toContain("UNPARSED");
      expect(line).not.toContain("tok-");
    }
    expect(logLines.join("\n")).toContain("conn-1");
  });
});

describe("ConnectionService.heldEmails and purgeHeldEmails (006 research R1, R2)", () => {
  it("counts only the user's objects from the last 30 days and gives the oldest (S1.2, FR-003)", async () => {
    raw.objects.set(`raw/${USER}/a.eml`, ago(27));
    raw.objects.set(`raw/${USER}/b.eml`, ago(1));
    raw.objects.set(`raw/${USER}/old.eml`, ago(31));
    raw.objects.set("raw/user-2/x.eml", ago(29));
    expect(await service.heldEmails(USER)).toEqual({ count: 2, oldestReceivedAt: ago(27), entries: 0 });
  });

  it("gives count 0 and no oldest date when nothing is held", async () => {
    raw.objects.set(`raw/${USER}/old.eml`, ago(40));
    expect(await service.heldEmails(USER)).toEqual({ count: 0, entries: 0 });
  });

  it("lets a failed listing throw from heldEmails", async () => {
    raw.failList = true;
    await expect(service.heldEmails(USER)).rejects.toThrow();
  });

  it("purgeHeldEmails deletes everything held and leaves the connection and its key working (S1.9)", async () => {
    const setup = await service.createGmail(USER);
    raw.objects.set(`raw/${USER}/a.eml`, ago(2));
    store.unparsed.set("UNPARSED#1", {});
    expect(await service.purgeHeldEmails(USER)).toEqual({ deleted: 1, left: 0 });
    expect(raw.objects.size).toBe(0);
    expect(store.unparsed.size).toBe(0);
    expect(store.connections.get("conn-1").status).toBe("pending");
    expect(await service.authenticate(setup.token)).toMatchObject({ connectionId: "conn-1" });
  });

  it("createGmail and rotate never call the raw store (spec Assumptions)", async () => {
    raw.objects.set(`raw/${USER}/a.eml`, ago(2));
    await service.createGmail(USER);
    await service.createGmail(USER);
    await service.rotate(USER, "conn-2");
    expect(raw.calls).toBe(0);
    expect(raw.objects.size).toBe(1);
  });
});

describe("ConnectionService.heldEmails counts the entries left (006 T032, FR-007a)", () => {
  beforeEach(async () => {
    await service.createGmail(USER);
    raw.objects.set(`raw/${USER}/a.eml`, ago(2));
    store.unparsed.set("UNPARSED#1", {});
    store.unparsed.set("UNPARSED#2", { stuck: true });
  });

  it("reports an entry that outlived its deleted email, so Delete them now stays", async () => {
    expect(await service.heldEmails(USER)).toEqual({ count: 1, oldestReceivedAt: ago(2), entries: 2 });
    expect(await service.revoke(USER, "conn-1")).toEqual({ deleted: 1, left: 1 });
    expect(await service.heldEmails(USER)).toEqual({ count: 0, entries: 1 });
  });

  it("gives an unknown count (throws) when the entries cannot be counted, as after a purge whose entries query failed", async () => {
    store.failUnparsedQuery = true;
    expect(await service.revoke(USER, "conn-1")).toEqual({ deleted: 1, left: null });
    await expect(service.heldEmails(USER)).rejects.toThrow();
  });
});
