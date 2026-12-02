import { Router } from "@aws-lambda-powertools/event-handler/http";
import { BudgetChanges, NewBudget } from "@shared/schemas/budget";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { ValidationError } from "../errors";
import { json, noContent, readJson } from "../http";
import { parse } from "../validation";

/** `/api/budgets` (003 contracts/api.md "Budgets"). */
export function budgetsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.post("/api/budgets", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewBudget, await readJson(req));
    return json(201, await factory.budgetService().create(userId, input));
  });

  r.patch("/api/budgets/:id", async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const changes = parse(BudgetChanges, await readJson(req));
    return json(200, await factory.budgetService().update(userId, params.id, changes));
  });

  r.delete("/api/budgets/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const version = Number((event as { queryStringParameters?: Record<string, string> }).queryStringParameters?.version);
    if (!Number.isInteger(version) || version < 1) throw new ValidationError("A version is required.", { version: "Required." });
    await factory.budgetService().delete(userId, params.id, version);
    return noContent();
  });

  return r;
}
