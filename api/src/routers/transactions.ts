import { Router } from "@aws-lambda-powertools/event-handler/http";
import { NewTransaction } from "@shared/schemas/transaction";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { ValidationError } from "../errors";
import { parse } from "../validation";

/** `/api/transactions` (contracts/api.md). */
export function transactionsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.post("/api/transactions", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewTransaction, await readJson(req));
    return json(201, await factory.transactionService().create(userId, input));
  });

  r.get("/api/transactions", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    const query = (event as { queryStringParameters?: Record<string, string> }).queryStringParameters ?? {};
    const { from, to } = query;
    if (!from || !to) throw new ValidationError("A date range is required.", { from: "Required.", to: "Required." });
    return json(200, await factory.transactionQueryService().list(userId, from, to));
  });

  return r;
}
