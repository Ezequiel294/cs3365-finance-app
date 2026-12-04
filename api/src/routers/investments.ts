import { Router } from "@aws-lambda-powertools/event-handler/http";
import { InvestmentChanges, NewInvestmentTransaction } from "@shared/schemas/investment";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { ValidationError } from "../errors";
import { json, noContent, readJson } from "../http";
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

  r.get("/api/investments/flows", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    const raw = (event as { queryStringParameters?: Record<string, string> }).queryStringParameters?.months;
    const months = raw === undefined ? 12 : Number(raw);
    if (!Number.isInteger(months) || months < 1 || months > 24) throw new ValidationError("Choose 1 to 24 months.", { months: "Choose 1 to 24 months." });
    return json(200, await factory.investmentService().monthlyFlows(userId, months));
  });

  r.delete("/api/investments/transactions/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const raw = (event as { queryStringParameters?: Record<string, string> }).queryStringParameters?.version;
    const version = raw === undefined || !/^\d+$/.test(raw) ? NaN : Number(raw);
    if (!Number.isInteger(version) || version < 1) throw new ValidationError("Reload and try again.", { version: "A version of 1 or more is required." });
    await factory.investmentService().remove(userId, params.id, version);
    return noContent();
  });

  r.patch("/api/investments/transactions/:id", async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const changes = parse(InvestmentChanges, await readJson(req));
    return json(200, await factory.investmentService().correct(userId, params.id, changes));
  });

  return r;
}
