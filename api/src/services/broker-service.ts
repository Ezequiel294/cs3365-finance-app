import type { NewBroker } from "@shared/schemas/investment";
import type { Broker } from "@shared/types";
import { ulid } from "ulid";
import type { Clock } from "../clock";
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

  /** The user's brokers by name. */
  async list(userId: string): Promise<Broker[]> {
    return this.deps.brokers.listBrokers(userId);
  }
}
