import { Router } from "@aws-lambda-powertools/event-handler/http";
import { RuleInput } from "@shared/schemas/rule";
import { AuthContext } from "../auth-context";
import type { ServiceFactory } from "../factory";
import { json, readJson } from "../http";
import { parse } from "../validation";

function decode(key: string): string {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

/** `PUT /api/rules/{merchantKey}` (contracts/api.md "Rules"). */
export function rulesRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.put("/api/rules/:merchantKey", async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(RuleInput, await readJson(req));
    return json(200, await factory.ruleService().upsert(userId, decode(params.merchantKey), input));
  });

  return r;
}
