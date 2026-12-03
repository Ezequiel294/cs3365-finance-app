import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json } from "../http";

/** `GET /api/fx/rate` (005 contracts/api.md "Exchange rate"): 200 with the rate or null, never a BCCR error. */
export function fxRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/fx/rate", async ({ event }) => {
    // Authenticated like every route, though the answer holds no user data.
    AuthContext.fromEvent(event);
    return json(200, { rate: await factory.fxService().latest() });
  });

  return r;
}
