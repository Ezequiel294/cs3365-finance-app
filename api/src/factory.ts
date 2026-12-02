import { SystemClock, type Clock } from './clock';
import { Config } from './config';
import { DynamoStore } from './repositories/dynamo-store';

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
}
