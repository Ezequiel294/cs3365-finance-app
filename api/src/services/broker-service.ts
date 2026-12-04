import type { FeeSchedule, NewBroker } from "@shared/schemas/investment";
import type { Broker } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError } from "../errors";
import type { BrokerStore } from "../repositories/reference-repository";

export interface BrokerServiceDeps {
  brokers: BrokerStore;
  clock: Clock;
  newId?: () => string;
}

/** A user's brokers and their six fees (07-S01, 07-S03; data-model.md Broker). */
export class BrokerService {
  private readonly newId: () => string;

  constructor(private readonly deps: BrokerServiceDeps) {
    this.newId = deps.newId ?? ulid;
  }

  /** A broker added without fees has every fee at zero (FR-001); names need not be unique (R15). */
  async create(userId: string, input: NewBroker): Promise<Broker> {
    const at = this.deps.clock.now().toISOString();
    const broker: Broker = { id: this.newId(), name: input.name.trim(), fees: input.fees, createdAt: at, updatedAt: at, version: 1 };
    await this.deps.brokers.putBroker(userId, broker);
    return broker;
  }

  /**
   * Replaces the six fees (07-S03). New suggestions and the selling estimate use them at once;
   * a fee already stored on a transaction never changes (FR-025). A stale version is a 409.
   */
  async update(userId: string, id: string, fees: FeeSchedule, version: number): Promise<Broker> {
    const current = await this.deps.brokers.getBroker(userId, id);
    if (!current) throw new NotFoundError("This broker no longer exists. Reload the page.");
    if (current.version !== version) throw new ConflictError("This broker changed since you opened it. Reload and try again.");
    const next: Broker = { ...current, fees, updatedAt: this.deps.clock.now().toISOString(), version: version + 1 };
    await this.deps.brokers.updateBroker(userId, next, version);
    return next;
  }

  /** The user's brokers by name. */
  async list(userId: string): Promise<Broker[]> {
    return this.deps.brokers.listBrokers(userId);
  }
}
