import { Router } from "@aws-lambda-powertools/event-handler/http";
import { InvestmentChanges, NewInvestmentTransaction } from "@shared/schemas/investment";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

/** `/api/investments` (007 contracts/api.md "Routes"); every route is the signed-in user's. */
export function investmentsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/investments/transactions", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.investmentService().list(userId));
  });

  r.post("/api/investments/transactions", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewInvestmentTransaction, await readJson(req));
    return json(201, await factory.investmentService().record(userId, input));
  });

  r.patch("/api/investments/transactions/:id", async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const changes = parse(InvestmentChanges, await readJson(req));
    return json(200, await factory.investmentService().correct(userId, params.id, changes));
  });

  return r;
}
