import { Router } from "@aws-lambda-powertools/event-handler/http";
import { NewImport } from "@shared/schemas/import";
import { AuthContext } from "../auth-context";
import { NotFoundError } from "../errors";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

/** `/api/imports` (contracts/api.md "Statement imports"). */
export function importsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.post("/api/imports", async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewImport, await readJson(req));
    const result = await factory.importService().createImport(userId, input.accountId, input.sha256, input.size, input.fileName);
    return json(201, result);
  });

  r.get("/api/imports/:id", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const job = await factory.importService().getImport(userId, params.id);
    if (!job) throw new NotFoundError("That import no longer exists.");
    return json(200, job);
  });

  r.post("/api/imports/:id/upload-failed", async ({ event, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.importService().markUploadFailed(userId, params.id));
  });

  return r;
}
