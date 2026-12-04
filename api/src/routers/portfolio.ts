import { Router } from "@aws-lambda-powertools/event-handler/http";
import { normalizeTicker } from "@shared/investments";
import { AuthContext } from "../auth-context";
import { ValidationError } from "../errors";
import type { ServiceFactory } from "../factory";
import { json } from "../http";

const query = (event: unknown) => (event as { queryStringParameters?: Record<string, string> }).queryStringParameters ?? {};

/** `/api/portfolio` (007 contracts/api.md "Routes"). */
export function portfolioRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/portfolio/quote", async ({ event }) => {
    AuthContext.fromEvent(event);
    const ticker = normalizeTicker(query(event).ticker ?? "");
    if (!ticker || ticker.length > 20) throw new ValidationError("Enter a ticker.", { ticker: "Enter a ticker of 1 to 20 characters." });
    return json(200, await factory.valuationService().quote(ticker));
  });

  r.get("/api/portfolio/valuation", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.valuationService().value(userId));
  });

  r.get("/api/portfolio/liquidation", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.valuationService().liquidation(userId));
  });

  return r;
}
