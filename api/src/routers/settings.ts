import { Router } from "@aws-lambda-powertools/event-handler/http";
import { SettingsChanges } from "@shared/schemas/settings";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

/** `/api/settings` (003 contracts/api.md "Settings"). */
export function settingsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get("/api/settings", async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.settingsService().get(userId));
  });

  r.put("/api/settings", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const changes = parse(SettingsChanges, await readJson(req)) as SettingsChanges;
    return json(200, await factory.settingsService().update(userId, changes));
  });

  return r;
}
