import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, noContent, readJson } from "../http";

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

  r.post("/api/review/duplicates/merge", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const body = (await readJson(req)) as { keepId: string; dropId: string; keepVersion: number; dropVersion: number };
    return json(200, await factory.reviewService().merge(userId, body.keepId, body.dropId, { keep: body.keepVersion, drop: body.dropVersion }));
  });

  r.post("/api/review/duplicates/dismiss", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const body = (await readJson(req)) as { id: string; version: number };
    await factory.reviewService().dismiss(userId, body.id, body.version);
    return noContent();
  });

  return r;
}
