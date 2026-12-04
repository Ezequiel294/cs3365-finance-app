import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { MissingObjectError, UnauthorizedError } from "../../src/errors";
import { IngestPipeline } from "../../src/ingest/ingest-pipeline";
import { FakeIngestion } from "../helpers/fake-ingestion";
import { FakeRawStore } from "../helpers/fake-raw-store";
import { FakeReference } from "../helpers/fake-reference";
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

  it("answers 5xx and releases the message claim when the stored email vanished before it was read (006 research R3)", async () => {
    const raw = new FakeRawStore();
    raw.getObject = async (key: string) => { throw new MissingObjectError(key); };
    const claims = new Map<string, string>();
    const ingestion = Object.assign(new FakeIngestion(), {
      claimMessage: async (_u: string, id: string) => { if (claims.has(id)) return false; claims.set(id, "processing"); return true; },
      releaseMessage: async (_u: string, id: string) => { if (claims.get(id) === "processing") claims.delete(id); },
      updateMessage: async () => {},
      putUnparsed: async () => {},
    });
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    const pipeline = new IngestPipeline({ ingestion, reference: new FakeReference(), raw, transactions: {} as never, clock, dkim: { verify: async () => true }, senders: () => ["notificacionbac@baccredomatic.cr"] } as never);
    const mime = readFileSync(join(__dirname, "..", "..", "..", "docs", "samples", "bac-card-alert.eml"), "utf8");
    const result = await appWith({ ...good }, pipeline).resolve(ingestEvent("/ingest/gmail", "POST", "key", mime), lambdaContext);
    expect(result.statusCode).toBeGreaterThanOrEqual(500);
    expect(raw.objects.size).toBe(1); // it was stored, then could not be read back
    expect(claims.size).toBe(0); // the claim was released, so the script's resend is processed
  });
});
