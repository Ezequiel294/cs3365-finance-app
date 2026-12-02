import { Router } from "@aws-lambda-powertools/event-handler/http";
import { NewCatalogEntry } from "@shared/schemas/catalog";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

/** `/api/catalog`, `/api/categories`, `/api/tags` (contracts/api.md "Catalog"). */
export function catalogRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/catalog", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.catalogService().list(userId));
  });

  r.post("/api/categories", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const { name } = parse(NewCatalogEntry, await readJson(req));
    return json(201, await factory.catalogService().createCategory(userId, name));
  });

  r.post("/api/tags", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const { name } = parse(NewCatalogEntry, await readJson(req));
    return json(201, await factory.catalogService().createTag(userId, name));
  });

  return r;
}
