import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import { ServiceUnavailableError } from "../errors";
import type { ServiceFactory } from "../factory";
import { json } from "../http";

const UNCOUNTED = "The alert emails held couldn't be checked right now. Try again.";

/** `/api/connections` (001 contracts/api.md "Connections", 006 contracts/api.md "Routes"). */
export function connectionsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.post("/api/connections/gmail", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(201, await factory.connectionService().createGmail(userId));
  });

  r.get("/api/connections", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.connectionService().list(userId));
  });

  // The held alert emails (006 research R1, R6). Two segments after `connections`, so they
  // never reach `DELETE /api/connections/{id}`.
  r.get("/api/connections/gmail/emails", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    try {
      return json(200, await factory.connectionService().heldEmails(userId));
    } catch {
      throw new ServiceUnavailableError(UNCOUNTED);
    }
  });

  // "Delete them now": the purge alone; with nothing to report, an unknown count is a 503 (R2).
  r.delete("/api/connections/gmail/emails", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    const result = await factory.connectionService().purgeHeldEmails(userId);
    if (result.left === null) throw new ServiceUnavailableError(UNCOUNTED);
    return json(200, result);
  });

  r.post("/api/connections/gmail/:id/rotate", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(201, await factory.connectionService().rotate(userId, params.id));
  });

  // Disconnect: the key is refused before any deletion, so this is 200 even when `left` is null.
  r.delete("/api/connections/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.connectionService().revoke(userId, params.id));
  });

  return r;
}
