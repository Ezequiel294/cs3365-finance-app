import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { ConflictError } from "../../src/errors";
import { AppLogger } from "../../src/logger";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

function app(importService: unknown) {
  return createApp(new TestFactory({ importService }), silent);
}

async function call(service: unknown, options: Parameters<typeof httpEvent>[0]) {
  const result = await app(service).resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {});

describe("Statement import routes (contracts/api.md)", () => {
  it("POST /api/imports returns 201 with the presigned upload", async () => {
    const service = { createImport: async () => ({ importId: "imp-1", upload: { url: "u", fields: { key: "k" } } }) };
    const { status, body } = await call(service, { method: "POST", path: "/api/imports", body: { accountId: "acc-1", fileName: "s.csv", sha256: "a".repeat(64), size: 1000 } });
    expect(status).toBe(201);
    expect(body).toMatchObject({ importId: "imp-1" });
  });

  it("POST with a bad body returns 400", async () => {
    const service = { createImport: async () => ({}) };
    const { status, body } = await call(service, { method: "POST", path: "/api/imports", body: { accountId: "acc-1", fileName: "s.csv", sha256: "a".repeat(64), size: 0 } });
    expect(status).toBe(400);
    expect(body.fields).toHaveProperty("size");
  });

  it("POST a file already imported returns 409 with its import id", async () => {
    const service = { createImport: async () => { throw new ConflictError("This file was already imported.", { importId: "imp-9" }); } };
    const { status, body } = await call(service, { method: "POST", path: "/api/imports", body: { accountId: "acc-1", fileName: "s.csv", sha256: "a".repeat(64), size: 1000 } });
    expect(status).toBe(409);
    expect(body).toMatchObject({ code: "CONFLICT", importId: "imp-9" });
  });

  it("GET /api/imports/{id} returns the job", async () => {
    const service = { getImport: async () => ({ id: "imp-1", status: "DONE", imported: 65 }) };
    const { status, body } = await call(service, { path: "/api/imports/imp-1" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: "DONE", imported: 65 });
  });

  it("GET an unknown import returns 404", async () => {
    const service = { getImport: async () => undefined };
    const { status } = await call(service, { path: "/api/imports/nope" });
    expect(status).toBe(404);
  });
});

describe("POST /api/imports/{id}/upload-failed (T150)", () => {
  it("returns 200 with the FAILED job", async () => {
    const service = { markUploadFailed: async (_u: string, id: string) => ({ id, status: "FAILED", failureReason: "The file could not be uploaded. Try again." }) };
    const { status, body } = await call(service, { method: "POST", path: "/api/imports/imp-1/upload-failed" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "imp-1", status: "FAILED" });
  });

  it("returns 409 when the job is no longer waiting for its file", async () => {
    const service = { markUploadFailed: async () => { throw new ConflictError("This import is no longer waiting for its file."); } };
    const { status } = await call(service, { method: "POST", path: "/api/imports/imp-1/upload-failed" });
    expect(status).toBe(409);
  });
});

describe("POST /api/imports passes the file name (T168)", () => {
  it("hands fileName to the service", async () => {
    let seen: unknown[] = [];
    const service = { createImport: async (...args: unknown[]) => { seen = args; return { importId: "imp-1", upload: { url: "u", fields: {} } }; } };
    await call(service, { method: "POST", path: "/api/imports", body: { accountId: "acc-1", fileName: "bn.csv", sha256: "a".repeat(64), size: 1000 } });
    expect(seen[4]).toBe("bn.csv");
  });
});
