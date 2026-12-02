import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, noContent } from "../http";

/** `/api/connections` (contracts/api.md "Connections"). */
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

  r.post("/api/connections/gmail/:id/rotate", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(201, await factory.connectionService().rotate(userId, params.id));
  });

  r.delete("/api/connections/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    await factory.connectionService().revoke(userId, params.id);
    return noContent();
  });

  return r;
}
