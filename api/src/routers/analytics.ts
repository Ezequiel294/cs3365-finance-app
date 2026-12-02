import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { ValidationError } from "../errors";
import { json } from "../http";
import { parse } from "../validation";
import { isRangeQuery, SpendingQuery } from "@shared/schemas/spending-query";

/** `/api/analytics/budgets` (003 contracts/api.md "Progress") and `/api/analytics/spending` (004 contracts/api.md "Spending"). */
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

  r.get("/api/analytics/spending", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    const query = (event as { queryStringParameters?: Record<string, string> }).queryStringParameters ?? {};
    const q = parse(SpendingQuery, query);
    const service = factory.spendingAnalyticsService();
    if (isRangeQuery(q)) return json(200, await service.summary(userId, q.from, q.to));
    if (q.groupBy === "tag") return json(200, await service.byTag(userId, q.month, q.currency));
    return json(200, await service.byCategory(userId, q.month, q.currency));
  });

  return r;
}
