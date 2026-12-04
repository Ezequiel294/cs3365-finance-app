import { SystemClock, type Clock } from './clock';
import { Config } from './config';
import { DynamoStore } from './repositories/dynamo-store';
import { ReferenceRepository } from './repositories/reference-repository';
import { TransactionRepository } from './repositories/transaction-repository';
import { IngestionRepository } from './repositories/ingestion-repository';
import { RawObjectStore } from './repositories/raw-object-store';
import { ImportService } from './services/import-service';
import { IngestPipeline } from './ingest/ingest-pipeline';
import { ConnectionService } from './services/connection-service';
import { DkimVerifier } from './ingest/dkim-verifier';
import { TemplateRegistry } from './ingest/template-registry';
import { GMAIL_SCRIPT } from './gmail-script/code';
import { ReviewService } from './services/review-service';
import { AccountService } from './services/account-service';
import { TransactionService } from './services/transaction-service';
import { DuplicateMatcher } from './ingest/duplicate-matcher';
import { TransactionQueryService } from './services/transaction-query-service';
import { CatalogService } from './services/catalog-service';
import { AggregateRepository } from './repositories/aggregate-repository';
import { RuleService } from './services/rule-service';
import { BudgetService } from './services/budget-service';
import { BudgetAnalyticsService } from './services/budget-analytics-service';
import { SettingsService } from './services/settings-service';
import { SpendingAnalyticsService } from './services/spending-analytics-service';
import { FxService } from './services/fx-service';
import { BccrRateProvider, ssmParameterReader } from './fx/bccr-rate-provider';
import { InvestmentTxRepository } from './repositories/investment-tx-repository';
import { InvestmentService } from './services/investment-service';
import { BrokerService } from './services/broker-service';
import { ValuationService } from './services/valuation-service';
import { PriceClient } from './prices/price-client';
import { YahooChartPriceProvider } from './prices/yahoo-chart-price-provider';

/** Builds each client, repository, and service once per Lambda container. */
export class ServiceFactory {
  private readonly singletons = new Map<string, unknown>();

  constructor(
    readonly config: Config = new Config(),
    readonly clock: Clock = new SystemClock(),
    private readonly storeFactory: () => DynamoStore = () => new DynamoStore(),
  ) {}

  protected once<T>(key: string, make: () => T): T {
    if (!this.singletons.has(key)) this.singletons.set(key, make());
    return this.singletons.get(key) as T;
  }

  store(): DynamoStore {
    return this.once('store', this.storeFactory);
  }

  referenceRepository(): ReferenceRepository {
    return this.once('referenceRepository', () => new ReferenceRepository(this.store(), this.config.referenceTable));
  }

  accountService(): AccountService {
    return this.once('accountService', () => new AccountService(this.referenceRepository()));
  }

  catalogService(): CatalogService {
    return this.once('catalogService', () => new CatalogService(this.referenceRepository()));
  }

  ruleService(): RuleService {
    return this.once('ruleService', () => new RuleService({
      rules: this.referenceRepository(),
      catalog: this.referenceRepository(),
      transactions: this.transactionService(),
      clock: this.clock,
    }));
  }

  aggregateRepository(): AggregateRepository {
    return this.once('aggregateRepository', () => new AggregateRepository(this.config.aggregatesTable, this.store()));
  }

  budgetService(): BudgetService {
    return this.once('budgetService', () => new BudgetService({ budgets: this.referenceRepository(), catalog: this.referenceRepository(), clock: this.clock }));
  }

  budgetAnalyticsService(): BudgetAnalyticsService {
    return this.once('budgetAnalyticsService', () => new BudgetAnalyticsService({ budgets: this.referenceRepository(), slices: this.aggregateRepository(), settings: this.referenceRepository() }));
  }

  /** The dashboard's and "Money in and out"'s figures (004 class diagram §8). */
  spendingAnalyticsService(): SpendingAnalyticsService {
    return this.once('spendingAnalyticsService', () => new SpendingAnalyticsService({ aggregates: this.aggregateRepository(), transactions: this.transactionRepository(), reference: this.referenceRepository() }));
  }

  settingsService(): SettingsService {
    return this.once('settingsService', () => new SettingsService({ settings: this.referenceRepository(), accounts: this.referenceRepository(), counts: this.aggregateRepository() }));
  }

  /** The latest BCCR buy rate (005 research R2); the provider reads Parameter Store once per container. */
  fxService(): FxService {
    return this.once('fxService', () => new FxService({
      store: this.aggregateRepository(),
      provider: new BccrRateProvider({ parameters: ssmParameterReader(), path: this.config.bccrParameterPath, indicator: this.config.bccrIndicator }),
      clock: this.clock,
    }));
  }

  transactionRepository(): TransactionRepository {
    return this.once('transactionRepository', () => new TransactionRepository(this.store(), this.config.transactionsTable));
  }

  transactionService(): TransactionService {
    return this.once('transactionService', () => new TransactionService({
      reference: this.referenceRepository(),
      catalog: this.referenceRepository(),
      transactions: this.transactionRepository(),
      store: this.store(),
      aggregates: this.aggregateRepository(),
      clock: this.clock,
      matcher: new DuplicateMatcher(this.transactionRepository()),
    }));
  }

  transactionQueryService(): TransactionQueryService {
    return this.once('transactionQueryService', () => new TransactionQueryService(this.transactionRepository()));
  }

  ingestionRepository(): IngestionRepository {
    return this.once('ingestionRepository', () => new IngestionRepository(this.store(), this.config.ingestionTable));
  }

  rawObjectStore(): RawObjectStore {
    return this.once('rawObjectStore', () => new RawObjectStore(this.config.rawBucket));
  }

  importService(): ImportService {
    return this.once('importService', () => new ImportService({
      ingestion: this.ingestionRepository(),
      reference: this.referenceRepository(),
      raw: this.rawObjectStore(),
      clock: this.clock,
    }));
  }

  ingestPipeline(): IngestPipeline {
    return this.once('ingestPipeline', () => new IngestPipeline({
      ingestion: this.ingestionRepository(),
      reference: this.referenceRepository(),
      raw: this.rawObjectStore(),
      transactions: this.transactionService(),
      clock: this.clock,
      dkim: new DkimVerifier(),
      senders: () => TemplateRegistry.senderAllowlist(),
    }));
  }

  reviewService(): ReviewService {
    return this.once('reviewService', () => new ReviewService({
      ingestion: this.ingestionRepository(),
      pipeline: this.ingestPipeline(),
      transactions: {
        listReview: (userId) => this.transactionRepository().listReview(userId),
        listUncategorized: (userId) => this.transactionRepository().listUncategorized(userId),
        dismissDuplicate: (userId, id, version) => this.transactionRepository().dismissDuplicate(userId, id, version),
        merge: (userId, keepId, dropId, versions) => this.transactionService().merge(userId, keepId, dropId, versions),
        get: (userId, id) => this.transactionRepository().get(userId, id),
      },
    }));
  }

  connectionService(): ConnectionService {
    return this.once('connectionService', () => new ConnectionService({
      ingestion: this.ingestionRepository(),
      raw: this.rawObjectStore(),
      senders: () => TemplateRegistry.senderAllowlist(),
      clock: this.clock,
      apiBase: this.config.apiBaseUrl,
      script: (apiBase) => this.gmailScript(apiBase),
    }));
  }

  investmentTxRepository(): InvestmentTxRepository {
    return this.once('investmentTxRepository', () => new InvestmentTxRepository(this.store(), this.config.investmentTxTable));
  }

  /** Investment transactions and their replay (007 class diagram §10a). */
  investmentService(): InvestmentService {
    return this.once('investmentService', () => new InvestmentService({
      brokers: this.referenceRepository(),
      investments: this.investmentTxRepository(),
      holdings: this.aggregateRepository(),
      writer: this.store(),
      clock: this.clock,
    }));
  }

  brokerService(): BrokerService {
    return this.once('brokerService', () => new BrokerService({ brokers: this.referenceRepository(), clock: this.clock }));
  }

  /** The shared price cache in front of Yahoo Finance (007 research R6, R7). */
  priceClient(): PriceClient {
    return this.once('priceClient', () => new PriceClient({ store: this.aggregateRepository(), provider: new YahooChartPriceProvider(), clock: this.clock }));
  }

  valuationService(): ValuationService {
    return this.once('valuationService', () => new ValuationService({
      holdings: this.aggregateRepository(),
      brokers: this.referenceRepository(),
      prices: this.priceClient(),
      investments: this.investmentTxRepository(),
      clock: this.clock,
    }));
  }

  private gmailScript(apiBase: string): string {
    return GMAIL_SCRIPT.replace('__API_BASE__', apiBase);
  }
}

