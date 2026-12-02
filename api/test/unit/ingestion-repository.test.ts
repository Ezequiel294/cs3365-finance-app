import { describe, expect, it } from "vitest";
import { IngestionRepository } from "../../src/repositories/ingestion-repository";

/** Records the calls the repository makes, and answers queries and conditions as told. */
class RecordingStore {
  calls: { op: string; args: unknown[] }[] = [];
  queryItems: Record<string, unknown>[] = [];
  failPut = false;
  async put(...args: unknown[]) {
    this.calls.push({ op: "put", args });
    if (this.failPut) {
      const e = new Error("failed") as Error & { name: string };
      e.name = "ConditionalCheckFailedException";
      throw e;
    }
  }
  async update(...args: unknown[]) { this.calls.push({ op: "update", args }); return {}; }
  async delete(...args: unknown[]) { this.calls.push({ op: "delete", args }); }
  async get(...args: unknown[]) { this.calls.push({ op: "get", args }); return { importId: "old" }; }
  async query(...args: unknown[]) { this.calls.push({ op: "query", args }); return this.queryItems; }
  async transactWrite(...args: unknown[]) { this.calls.push({ op: "transactWrite", args }); }
}

const NOW = new Date("2026-12-02T12:00:00.000Z");

function repo() {
  const store = new RecordingStore();
  return { store, repo: new IngestionRepository(store as never, "Ingestion") };
}

describe("IngestionRepository file claim (T150, FR-017: a stuck claim can be claimed again)", () => {
  it("writes the claim with its time and accepts a FAILED, stuck UPLOADING, or stuck PROCESSING claim", async () => {
    const { store, repo: r } = repo();
    await r.claimFile("u1", "sha", "imp-2", NOW);
    const [item, condition] = store.calls[0].args.slice(1) as [Record<string, unknown>, { expression: string; values: Record<string, unknown> }];
    expect(item).toMatchObject({ SK: "FILE#sha", importId: "imp-2", status: "UPLOADING", updatedAt: NOW.toISOString() });
    expect(condition.expression).toContain(":failed");
    expect(condition.expression).toContain(":uploading");
    expect(condition.expression).toContain(":processing");
    expect(condition.values[":uploadCutoff"]).toBe("2026-12-02T11:55:00.000Z");
    expect(condition.values[":processingCutoff"]).toBe("2026-12-02T11:58:00.000Z");
  });

  it("records the time of each status change", async () => {
    const { store, repo: r } = repo();
    await r.setFileStatus("u1", "sha", "PROCESSING", NOW.toISOString());
    const [, , expression, attrs] = store.calls[0].args as [unknown, unknown, string, { values: Record<string, unknown> }];
    expect(expression).toContain("updatedAt");
    expect(attrs.values[":at"]).toBe(NOW.toISOString());
  });
});

describe("IngestionRepository unparsed entries (T153, US7/AC1, FR-025)", () => {
  it("deletes the UNPARSED# item instead of only removing its reason", async () => {
    const { store, repo: r } = repo();
    await r.deleteUnparsed("u1", { messageId: "m1", receivedAt: "2026-12-01T10:00:00.000Z" });
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0].op).toBe("delete");
    expect(store.calls[0].args[1]).toEqual({ PK: "USER#u1", SK: "UNPARSED#2026-12-01T10:00:00.000Z#m1" });
  });

  it("does not list an entry left without a reason by an earlier retry", async () => {
    const { store, repo: r } = repo();
    const recent = new Date(Date.now() - 60_000).toISOString();
    store.queryItems = [
      { PK: "USER#u1", SK: "UNPARSED#a", messageId: "a", receivedAt: recent, reason: "NO_TEMPLATE" },
      { PK: "USER#u1", SK: "UNPARSED#b", messageId: "b", receivedAt: recent },
    ];
    const list = await r.listUnparsed("u1");
    expect(list.map((e) => e.messageId)).toEqual(["a"]);
  });
});

describe("IngestionRepository message claim (T154, FR-021, FR-026, US6/AC10)", () => {
  it("claims with its time and takes back a claim still processing after a minute", async () => {
    const { store, repo: r } = repo();
    await expect(r.claimMessage("u1", "m1", NOW)).resolves.toBe(true);
    const [item, condition] = store.calls[0].args.slice(1) as [Record<string, unknown>, { expression: string; values: Record<string, unknown> }];
    expect(item).toMatchObject({ SK: "MSG#m1", status: "processing", claimedAt: NOW.toISOString() });
    expect(condition.expression).toContain(":processing");
    expect(condition.values[":cutoff"]).toBe("2026-12-02T11:59:00.000Z");
  });

  it("answers false when the claim holds", async () => {
    const { store, repo: r } = repo();
    store.failPut = true;
    await expect(r.claimMessage("u1", "m1", NOW)).resolves.toBe(false);
  });

  it("releases a claim that is still processing", async () => {
    const { store, repo: r } = repo();
    await r.releaseMessage("u1", "m1");
    expect(store.calls[0].op).toBe("delete");
    expect(store.calls[0].args[1]).toEqual({ PK: "USER#u1", SK: "MSG#m1" });
  });
});

describe("IngestionRepository.writeConnections (T174, research R8)", () => {
  it("puts and deletes every connection and token in one TransactWriteItems", async () => {
    const { store, repo: r } = repo();
    await r.writeConnections("u1", [
      { connection: { id: "old", type: "gmail", status: "revoked", tokenPrefix: "abcdef", createdAt: "x" }, deleteTokenHash: "h-old" },
      { connection: { id: "new", type: "gmail", status: "pending", tokenPrefix: "ghijkl", createdAt: "y" }, putToken: { hash: "h-new", userId: "u1", connectionId: "new" } },
    ]);
    expect(store.calls.map((c) => c.op)).toEqual(["transactWrite"]);
    expect((store.calls[0].args[0] as unknown[]).length).toBe(4);
  });
});
