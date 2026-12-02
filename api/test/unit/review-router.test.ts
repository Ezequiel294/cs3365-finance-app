import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { ConflictError, GoneError, NotFoundError } from "../../src/errors";
import { AppLogger } from "../../src/logger";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

function app(reviewService: unknown) {
  return createApp(new TestFactory({ reviewService }), silent);
}
async function call(service: unknown, options: Parameters<typeof httpEvent>[0]) {
  const result = await app(service).resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("Review routes (contracts/api.md)", () => {
  it("GET /api/review returns the lists and a count", async () => {
    const service = { list: async () => ({ duplicates: [], unparsed: [{ messageId: "m1", receivedAt: "x", reason: "NO_TEMPLATE" }], count: 1 }) };
    const { status, body } = await call(service, { path: "/api/review" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ count: 1 });
  });

  it("POST retry returns the status", async () => {
    const service = { retry: async () => ({ status: "imported" }) };
    const { status, body } = await call(service, { method: "POST", path: "/api/review/messages/m1/retry" });
    expect(status).toBe(200);
    expect(body.status).toBe("imported");
  });

  it("maps 404, 409, and 410", async () => {
    expect((await call({ retry: async () => { throw new NotFoundError(); } }, { method: "POST", path: "/api/review/messages/m1/retry" })).status).toBe(404);
    expect((await call({ retry: async () => { throw new ConflictError("Nothing to retry."); } }, { method: "POST", path: "/api/review/messages/m1/retry" })).status).toBe(409);
    const gone = await call({ retry: async () => { throw new GoneError("This email is no longer stored. Add the purchase by hand or import its statement."); } }, { method: "POST", path: "/api/review/messages/m1/retry" });
    expect(gone.status).toBe(410);
    expect(gone.body.message).toMatch(/no longer stored/);
  });
});
