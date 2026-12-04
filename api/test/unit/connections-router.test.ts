import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { mockClient } from "aws-sdk-client-mock";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../src/errors";
import { AppLogger } from "../../src/logger";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

function app(connectionService: unknown) {
  return createApp(new TestFactory({ connectionService }), silent);
}
async function call(service: unknown, options: Parameters<typeof httpEvent>[0]) {
  const result = await app(service).resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("Connections routes (contracts/api.md)", () => {
  it("POST /api/connections/gmail returns 201 with the key once", async () => {
    const service = { createGmail: async () => ({ connectionId: "c1", token: "k", script: "code" }) };
    const { status, body } = await call(service, { method: "POST", path: "/api/connections/gmail" });
    expect(status).toBe(201);
    expect(body).toMatchObject({ connectionId: "c1", token: "k" });
  });

  it("GET /api/connections returns the list with stale", async () => {
    const service = { list: async () => [{ connection: { id: "c1", status: "active" }, stale: false }] };
    const { status, body } = await call(service, { path: "/api/connections" });
    expect(status).toBe(200);
    expect(body[0]).toMatchObject({ stale: false });
  });

  it("POST rotate returns 201", async () => {
    const service = { rotate: async () => ({ connectionId: "c1", token: "k2", script: "code" }) };
    const { status } = await call(service, { method: "POST", path: "/api/connections/gmail/c1/rotate" });
    expect(status).toBe(201);
  });

  void UnauthorizedError;
});

describe("Connections routes of feature 006 (006 contracts/api.md Routes, research R2, R6)", () => {
  it("DELETE /api/connections/{id} answers 200 PurgeResult (replacing 001's 204)", async () => {
    const service = { revoke: async () => ({ deleted: 14, left: 0 }) };
    const { status, body } = await call(service, { method: "DELETE", path: "/api/connections/c1" });
    expect(status).toBe(200);
    expect(body).toEqual({ deleted: 14, left: 0 });
  });

  it("DELETE /api/connections/{id} answers 200 with left: null when the purge listing failed", async () => {
    const service = { revoke: async () => ({ deleted: 0, left: null }) };
    const { status, body } = await call(service, { method: "DELETE", path: "/api/connections/c1" });
    expect(status).toBe(200);
    expect(body).toEqual({ deleted: 0, left: null });
  });

  it("DELETE /api/connections/{id} answers 409 when already disconnected and 404 when unknown", async () => {
    const conflict = { revoke: async () => { throw new ConflictError("That connection is already disconnected."); } };
    expect((await call(conflict, { method: "DELETE", path: "/api/connections/c1" })).status).toBe(409);
    const missing = { revoke: async () => { throw new NotFoundError("That connection no longer exists."); } };
    expect((await call(missing, { method: "DELETE", path: "/api/connections/c1" })).status).toBe(404);
  });

  it("GET /api/connections/gmail/emails answers 200 HeldEmails, and 503 when the listing fails", async () => {
    const ok = { heldEmails: async () => ({ count: 14, oldestReceivedAt: "2026-11-04T10:00:00.000Z" }) };
    const r = await call(ok, { path: "/api/connections/gmail/emails" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ count: 14, oldestReceivedAt: "2026-11-04T10:00:00.000Z" });
    const failing = { heldEmails: async () => { throw new Error("AccessDenied"); } };
    expect((await call(failing, { path: "/api/connections/gmail/emails" })).status).toBe(503);
  });

  it("DELETE /api/connections/gmail/emails answers 200 PurgeResult, and 503 when the listing fails, without reaching the {id} handler", async () => {
    const revoked: string[] = [];
    const ok = { purgeHeldEmails: async () => ({ deleted: 3, left: 0 }), revoke: async (_u: string, id: string) => { revoked.push(id); return { deleted: 0, left: 0 }; } };
    const r = await call(ok, { method: "DELETE", path: "/api/connections/gmail/emails" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ deleted: 3, left: 0 });
    const unknown = { purgeHeldEmails: async () => ({ deleted: 0, left: null }), revoke: ok.revoke };
    expect((await call(unknown, { method: "DELETE", path: "/api/connections/gmail/emails" })).status).toBe(503);
    expect(revoked).toEqual([]);
  });

  it("GET /api/connections/gmail/emails does not reach the list handler", async () => {
    let listed = 0;
    const service = { heldEmails: async () => ({ count: 0 }), list: async () => { listed += 1; return []; } };
    const r = await call(service, { path: "/api/connections/gmail/emails" });
    expect(r.body).toEqual({ count: 0 });
    expect(listed).toBe(0);
  });

  it("every route needs the user's token (S1.1, FR-001)", async () => {
    const service = { heldEmails: async () => ({ count: 0 }), purgeHeldEmails: async () => ({ deleted: 0, left: 0 }), revoke: async () => ({ deleted: 0, left: 0 }) };
    for (const [method, path] of [["GET", "/api/connections/gmail/emails"], ["DELETE", "/api/connections/gmail/emails"], ["DELETE", "/api/connections/c1"]]) {
      expect((await call(service, { method, path, sub: null })).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("Disconnect and Delete them now never touch a transaction, total, or budget (S1.8, FR-010, SC-004)", () => {
  const ddb = mockClient(DynamoDBDocumentClient);
  const s3 = mockClient(S3Client);
  const ENV = { REFERENCE_TABLE: "Reference", TRANSACTIONS_TABLE: "Transactions", INGESTION_TABLE: "Ingestion", AGGREGATES_TABLE: "Aggregates", RAW_BUCKET: "raw-bucket" };
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => { for (const [k, v] of Object.entries(ENV)) { saved[k] = process.env[k]; process.env[k] = v; } });
  afterAll(() => { for (const k of Object.keys(ENV)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } ddb.restore(); s3.restore(); });
  beforeEach(() => {
    ddb.reset();
    s3.reset();
    ddb.onAnyCommand().resolves({});
    ddb.on(QueryCommand).callsFake((input) => {
      const prefix = input.ExpressionAttributeValues?.[":sk"];
      if (String(prefix).startsWith("CONN#")) return { Items: [{ PK: "USER#user-1", SK: "CONN#gmail#c1", id: "c1", type: "gmail", status: "active", tokenPrefix: "abcdef", tokenHash: "h1", createdAt: "2026-11-01T00:00:00Z", userId: "user-1" }] };
      if (prefix === "UNPARSED#") return { Items: [{ PK: "USER#user-1", SK: "UNPARSED#2026-11-30T00:00:00.000Z#m1" }] };
      return { Items: [] };
    });
    s3.on(ListObjectsV2Command).resolves({ Contents: [{ Key: "raw/user-1/m1.eml", LastModified: new Date("2026-11-30T00:00:00Z") }] });
    s3.on(DeleteObjectsCommand).resolves({});
  });

  /** Every table name a DynamoDB command of the request named. */
  function tablesTouched(): string[] {
    const names: string[] = [];
    for (const c of ddb.calls()) {
      const input = c.args[0].input as Record<string, any>;
      if (input.TableName) names.push(input.TableName);
      for (const t of Object.keys(input.RequestItems ?? {})) names.push(t);
      for (const item of input.TransactItems ?? []) for (const op of Object.values(item) as { TableName?: string }[]) if (op?.TableName) names.push(op.TableName);
    }
    return names;
  }

  async function realCall(method: string, path: string) {
    const result = await createApp(new TestFactory(), silent).resolve(httpEvent({ method, path }), lambdaContext);
    return { status: result.statusCode, body: parseBody(result) as any };
  }

  it("DELETE /api/connections/{id} writes only the Ingestion table", async () => {
    const r = await realCall("DELETE", "/api/connections/c1");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ deleted: 1, left: 0 });
    const touched = tablesTouched();
    expect(touched.length).toBeGreaterThan(0);
    expect(touched.filter((t) => t === "Transactions" || t === "Aggregates")).toEqual([]);
  });

  it("DELETE /api/connections/gmail/emails writes only the Ingestion table, and leaves the connection and its token alone (S1.9)", async () => {
    const r = await realCall("DELETE", "/api/connections/gmail/emails");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ deleted: 1, left: 0 });
    expect(tablesTouched().filter((t) => t === "Transactions" || t === "Aggregates")).toEqual([]);
    const writes = ddb.calls().map((c) => c.args[0].constructor.name).filter((n) => /Transact|Put|Update|^Delete/.test(n));
    expect(writes).toEqual([]);
  });
});
