import { Router } from '@aws-lambda-powertools/event-handler/http';
import { AccountChanges, NewAccount } from '@shared/schemas/account';
import { AuthContext } from '../auth-context';
import type { ServiceFactory } from '../factory';
import { json, readJson } from '../http';
import { parse } from '../validation';

/** `/api/accounts` (contracts/api.md "Accounts"). */
export function accountsRouter(factory: ServiceFactory): Router {
  const r = new Router();

  r.get('/api/accounts', async ({ event }) => {
    const { userId } = AuthContext.fromEvent(event);
    return json(200, await factory.accountService().list(userId));
  });

  r.post('/api/accounts', async ({ event, req }) => {
    const { userId } = AuthContext.fromEvent(event);
    const input = parse(NewAccount, await readJson(req));
    return json(201, await factory.accountService().create(userId, input));
  });

  r.patch('/api/accounts/:id', async ({ event, req, params }) => {
    const { userId } = AuthContext.fromEvent(event);
    const { version, ...changes } = parse(AccountChanges, await readJson(req));
    return json(200, await factory.accountService().update(userId, params.id, changes, version));
  });

  return r;
}
