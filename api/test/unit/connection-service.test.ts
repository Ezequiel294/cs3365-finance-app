import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../src/errors";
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
  // helper for tests
  tokenHashFor(connId: string) {
    for (const [h, t] of this.tokens) if (t.connectionId === connId) return h;
    return undefined;
  }
}

let store: FakeConn;
let service: ConnectionService;
let now: Date;

beforeEach(() => {
  store = new FakeConn();
  now = new Date("2026-12-01T18:00:00Z");
  let n = 0;
  service = new ConnectionService({
    ingestion: store as never,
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
