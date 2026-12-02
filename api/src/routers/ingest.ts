import { Router } from "@aws-lambda-powertools/event-handler/http";
import { UnauthorizedError } from "../errors";
import type { ServiceFactory } from "../factory";
import { json, noContent } from "../http";
import { TemplateRegistry } from "../ingest/template-registry";

const LABEL = "financeapp-processed";

function bearer(event: unknown): string {
  const headers = (event as { headers?: Record<string, string> }).headers ?? {};
  const auth = headers.authorization ?? headers.Authorization ?? "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) throw new UnauthorizedError("The key was not accepted.");
  return m[1];
}

/** `/ingest/gmail*` (contracts/gmail-ingest.md). No Cognito authorizer; authenticates the key. */
export function ingestRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/ingest/gmail/config", async ({ event }) => {
    await factory.connectionService().authenticate(bearer(event));
    return json(200, { senders: TemplateRegistry.senderAllowlist(), label: LABEL });
  });

  r.post("/ingest/gmail", async ({ event, req }) => {
    const { userId } = await factory.connectionService().authenticate(bearer(event));
    const mime = await req.text();
    const result = await factory.ingestPipeline().ingestRawEmail(userId, mime);
    return json(200, result);
  });

  r.post("/ingest/gmail/heartbeat", async ({ event }) => {
    await factory.connectionService().heartbeat(bearer(event));
    return noContent();
  });

  return r;
}
