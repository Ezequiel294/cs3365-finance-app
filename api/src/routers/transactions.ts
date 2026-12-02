import { Router } from "@aws-lambda-powertools/event-handler/http";
import { NewTransaction, TransactionChanges } from "@shared/schemas/transaction";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, noContent, readJson } from "../http";
import { NotFoundError, ValidationError } from "../errors";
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

  // Category, tags, and type (02-S02, research R5). No version: the edit applies to the latest.
  r.patch("/api/transactions/:id", async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const changes = parse(TransactionChanges, await readJson(req));
    return json(200, await factory.transactionService().update(userId, params.id, changes, "user"));
  });

  r.delete("/api/transactions/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const version = Number((event as { queryStringParameters?: Record<string, string> }).queryStringParameters?.version);
    if (!Number.isInteger(version) || version < 1) throw new ValidationError("A version is required.", { version: "Required." });
    await factory.transactionService().delete(userId, params.id, version);
    return noContent();
  });

  return r;
}
