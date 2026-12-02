import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json } from "../http";

/** `/api/review` (contracts/api.md "Review inbox"). */
export function reviewRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/review", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.reviewService().list(userId));
  });

  r.post("/api/review/messages/:messageId/retry", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.reviewService().retry(userId, params.messageId));
  });

  return r;
}
