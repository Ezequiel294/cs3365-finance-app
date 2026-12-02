import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, UnauthorizedError } from "../../src/errors";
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
  async writeConnection(connection: any, putToken?: { hash: string; userId: string; connectionId: string }, deleteTokenHash?: string) {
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
