import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { ValidationError } from "../errors";
import { json } from "../http";

/** `/api/analytics/budgets` (003 contracts/api.md "Progress"); spending analytics arrive with 04. */
export function analyticsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/analytics/budgets", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    // Today in Costa Rica, as every transaction's localDate (FR-023).
    return json(200, await factory.budgetAnalyticsService().progress(userId, factory.clock.today()));
  });

  r.get("/api/analytics/budgets/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const view = (event as { queryStringParameters?: Record<string, string> }).queryStringParameters?.view;
    if (view !== "burndown") throw new ValidationError("Choose a view.", { view: "Only view=burndown is available." });
    return json(200, await factory.budgetAnalyticsService().burndown(userId, params.id, factory.clock.today()));
  });

  return r;
}
