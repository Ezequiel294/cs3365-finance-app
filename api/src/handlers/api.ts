import { Router } from '@aws-lambda-powertools/event-handler/http';
import type { Context } from 'aws-lambda';
import { registerErrorHandler } from '../error-handler';
import { ServiceFactory } from '../factory';
import { logger as defaultLogger, type AppLogger } from '../logger';
import { accountsRouter } from '../routers/accounts';
import { transactionsRouter } from '../routers/transactions';
import { importsRouter } from '../routers/imports';
import { connectionsRouter } from '../routers/connections';
import { ingestRouter } from '../routers/ingest';
import { reviewRouter } from '../routers/review';
import { catalogRouter } from '../routers/catalog';
import { rulesRouter } from '../routers/rules';
import { budgetsRouter } from '../routers/budgets';
import { analyticsRouter } from '../routers/analytics';
import { settingsRouter } from '../routers/settings';
import { fxRouter } from '../routers/fx';
import { investmentsRouter } from '../routers/investments';
import { brokersRouter } from '../routers/brokers';
import { portfolioRouter } from '../routers/portfolio';

/** `ApiFn`: one Powertools router with a feature router per route prefix (class diagram 3a). */
export function createApp(factory: ServiceFactory = new ServiceFactory(), logger: AppLogger = defaultLogger): Router {
  const app = new Router();
  registerErrorHandler(app, logger);
  app.includeRouter(accountsRouter(factory));
  app.includeRouter(transactionsRouter(factory));
  app.includeRouter(importsRouter(factory));
  app.includeRouter(connectionsRouter(factory));
  app.includeRouter(ingestRouter(factory));
  app.includeRouter(reviewRouter(factory));
  app.includeRouter(catalogRouter(factory));
  app.includeRouter(rulesRouter(factory));
  app.includeRouter(budgetsRouter(factory));
  app.includeRouter(analyticsRouter(factory));
  app.includeRouter(settingsRouter(factory));
  app.includeRouter(fxRouter(factory));
  app.includeRouter(investmentsRouter(factory));
  app.includeRouter(brokersRouter(factory));
  app.includeRouter(portfolioRouter(factory));
  return app;
}

let app: Router | undefined;

export async function handler(event: unknown, context: Context) {
  app ??= createApp();
  return app.resolve(event, context);
}
