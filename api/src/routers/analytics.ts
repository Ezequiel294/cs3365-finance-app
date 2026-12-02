import { Router } from "@aws-lambda-powertools/event-handler/http";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json } from "../http";

/** `/api/analytics/budgets` (003 contracts/api.md "Progress"); spending analytics arrive with 04. */
export function analyticsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/analytics/budgets", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    // Today in Costa Rica, as every transaction's localDate (FR-023).
    return json(200, await factory.budgetAnalyticsService().progress(userId, factory.clock.today()));
  });

  return r;
}
