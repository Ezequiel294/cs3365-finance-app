import { Router } from "@aws-lambda-powertools/event-handler/http";
import { NewBroker } from "@shared/schemas/investment";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

/** `/api/brokers` (007 contracts/api.md "Routes"). */
export function brokersRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/brokers", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.brokerService().list(userId));
  });

  r.post("/api/brokers", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewBroker, await readJson(req));
    return json(201, await factory.brokerService().create(userId, input));
  });

  return r;
}
