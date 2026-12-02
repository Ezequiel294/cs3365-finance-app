import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { UnauthorizedError } from "../../src/errors";
import { AppLogger } from "../../src/logger";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

function appWith(connection: unknown, pipeline: unknown) {
  return createApp(new TestFactory({ connectionService: connection, ingestPipeline: pipeline }), silent);
}

/** /ingest/* carries a bearer key, not a Cognito sub. */
function ingestEvent(path: string, method: string, bearer?: string, body?: string) {
  return httpEvent({ method, path, sub: null, rawBody: body, headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });
}

describe("Ingest routes (contracts/gmail-ingest.md)", () => {
  const good = { authenticate: async (t: string) => { if (t !== "key") throw new UnauthorizedError(); return { userId: "u1", connectionId: "c1" }; }, heartbeat: async () => {} };

  it("GET /ingest/gmail/config returns the senders and label", async () => {
    const app = appWith({ ...good }, {});
    const result = await app.resolve(ingestEvent("/ingest/gmail/config", "GET", "key"), lambdaContext);
    expect(result.statusCode).toBe(200);
    const body = parseBody(result) as any;
    expect(body.label).toBe("financeapp-processed");
    expect(body.senders).toContain("notificacionbac@baccredomatic.cr");
  });

  it("refuses an unknown key with 401", async () => {
    const app = appWith({ ...good }, {});
    const result = await app.resolve(ingestEvent("/ingest/gmail/config", "GET", "wrong"), lambdaContext);
    expect(result.statusCode).toBe(401);
  });

  it("POST /ingest/gmail returns the processing status", async () => {
    const pipeline = { ingestRawEmail: async () => ({ status: "imported", transactionId: "t1" }) };
    const app = appWith({ ...good }, pipeline);
    const result = await app.resolve(ingestEvent("/ingest/gmail", "POST", "key", "raw mime"), lambdaContext);
    expect(result.statusCode).toBe(200);
    expect((parseBody(result) as any).status).toBe("imported");
  });

  it("POST /ingest/gmail/heartbeat returns 204", async () => {
    const app = appWith({ ...good }, {});
    const result = await app.resolve(ingestEvent("/ingest/gmail/heartbeat", "POST", "key"), lambdaContext);
    expect(result.statusCode).toBe(204);
  });
});
