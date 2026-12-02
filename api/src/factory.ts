import { SystemClock, type Clock } from './clock';
import { Config } from './config';
import { DynamoStore } from './repositories/dynamo-store';
import { ReferenceRepository } from './repositories/reference-repository';
import { TransactionRepository } from './repositories/transaction-repository';
import { AccountService } from './services/account-service';
import { TransactionService } from './services/transaction-service';
import { TransactionQueryService } from './services/transaction-query-service';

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

  transactionRepository(): TransactionRepository {
    return this.once('transactionRepository', () => new TransactionRepository(this.store(), this.config.transactionsTable));
  }

  transactionService(): TransactionService {
    return this.once('transactionService', () => new TransactionService({
      reference: this.referenceRepository(),
      transactions: this.transactionRepository(),
      store: this.store(),
      clock: this.clock,
    }));
  }

  transactionQueryService(): TransactionQueryService {
    return this.once('transactionQueryService', () => new TransactionQueryService(this.transactionRepository()));
  }
}
