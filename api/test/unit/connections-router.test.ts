import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { UnauthorizedError } from "../../src/errors";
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

  it("DELETE /api/connections/{id} returns 204", async () => {
    const service = { revoke: async () => {} };
    const { status } = await call(service, { method: "DELETE", path: "/api/connections/c1" });
    expect(status).toBe(204);
  });
  void UnauthorizedError;
});
