import { ConflictError, GoneError, NotFoundError } from "../errors";
import { isConditionFailure } from "../repositories/dynamo-store";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface UnparsedEmail {
  messageId: string;
  receivedAt: string;
  reason: string;
}

export interface ReviewMessageStore {
  getMessage(userId: string, messageId: string): Promise<{ messageId: string; status: string; reason?: string; receivedAt: string } | undefined>;
  updateMessage(userId: string, message: Record<string, unknown>): Promise<void>;
  deleteUnparsed(userId: string, entry: { messageId: string; receivedAt: string }): Promise<void>;
  listUnparsed(userId: string): Promise<UnparsedEmail[]>;
}

export interface ReviewPipeline {
  reprocessFromStore(userId: string, messageId: string): Promise<{ status: string; reason?: string; transactionId?: string }>;
}

export interface ReviewTransactions {
  listReview(userId: string): Promise<{ id: string; possibleDuplicateOf?: string; reviewSK?: string }[]>;
  listUncategorized?(userId: string): Promise<unknown[]>;
  dismissDuplicate(userId: string, id: string, version: number): Promise<void>;
  merge(userId: string, keepId: string, dropId: string, versions: { keep: number; drop: number }): Promise<unknown>;
  get?(userId: string, id: string): Promise<unknown>;
}

export interface ReviewList {
  /** Transactions waiting for a category, newest first (02-S06). */
  uncategorized: unknown[];
  duplicates: unknown[];
  unparsed: UnparsedEmail[];
  count: number;
}

export interface ReviewServiceDeps {
  ingestion: ReviewMessageStore;
  pipeline: ReviewPipeline;
  transactions?: ReviewTransactions;
}

/** The review inbox: unparsed emails and (from US8) possible duplicates (class diagram 5b). */
export class ReviewService {
  constructor(private readonly deps: ReviewServiceDeps) {}

  async list(userId: string): Promise<ReviewList> {
    const [unparsed, duplicates, uncategorized] = await Promise.all([
      this.deps.ingestion.listUnparsed(userId),
      this.listDuplicates(userId),
      this.deps.transactions?.listUncategorized?.(userId) ?? Promise.resolve([]),
    ]);
    // The number the shell's Review badge shows (contracts/api.md, SC-006).
    return { uncategorized, duplicates, unparsed, count: uncategorized.length + duplicates.length + unparsed.length };
  }

  /** The possible-duplicate pairs waiting for a decision (01-S04). */
  async listDuplicates(userId: string): Promise<{ a: unknown; b: unknown }[]> {
    if (!this.deps.transactions) return [];
    const flagged = await this.deps.transactions.listReview(userId);
    const byId = new Map(flagged.map((t) => [t.id, t]));
    const pairs: { a: unknown; b: unknown }[] = [];
    const seen = new Set<string>();
    for (const t of flagged) {
      const partnerId = t.possibleDuplicateOf;
      if (!partnerId || seen.has(t.id)) continue;
      const partner = byId.get(partnerId) ?? (this.deps.transactions.get ? await this.deps.transactions.get(userId, partnerId) : undefined);
      seen.add(t.id);
      if (partnerId) seen.add(partnerId);
      // A partner deleted before the flag was cleared leaves no pair to decide on (plan: R5).
      if (!partner) continue;
      pairs.push({ a: t, b: partner });
    }
    return pairs;
  }

  async merge(userId: string, keepId: string, dropId: string, versions: { keep: number; drop: number }): Promise<unknown> {
    if (!this.deps.transactions) throw new ConflictError("Nothing to merge.");
    return this.deps.transactions.merge(userId, keepId, dropId, versions);
  }

  async dismiss(userId: string, id: string, version: number): Promise<void> {
    if (!this.deps.transactions) return;
    if (this.deps.transactions.get && !(await this.deps.transactions.get(userId, id))) throw new NotFoundError("That transaction no longer exists.");
    try {
      await this.deps.transactions.dismissDuplicate(userId, id, version);
    } catch (e) {
      if (isConditionFailure(e)) throw new ConflictError("One of these transactions changed since you opened it. Reload and try again.");
      throw e;
    }
  }

  /** Retries an email that was not understood (01-S08c, research R7). */
  async retry(userId: string, messageId: string): Promise<{ status: string; reason?: string; transactionId?: string }> {
    const message = await this.deps.ingestion.getMessage(userId, messageId);
    if (!message) throw new NotFoundError("That email no longer exists.");
    if (message.status !== "unparsed") throw new ConflictError("Nothing to retry.");
    if (Date.now() - new Date(message.receivedAt).getTime() > THIRTY_DAYS_MS) {
      await this.deps.ingestion.deleteUnparsed(userId, message);
      throw new GoneError("This email is no longer stored. Add the purchase by hand or import its statement.");
    }
    await this.deps.ingestion.updateMessage(userId, { messageId, status: "processing", receivedAt: message.receivedAt });
    await this.deps.ingestion.deleteUnparsed(userId, message);
    return this.deps.pipeline.reprocessFromStore(userId, messageId);
  }
}
