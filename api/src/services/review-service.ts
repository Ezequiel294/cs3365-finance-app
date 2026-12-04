import { ConflictError, GoneError, MissingObjectError, NotFoundError } from "../errors";
import { isConditionFailure } from "../repositories/dynamo-store";
import { STUCK_MESSAGE_MS } from "../repositories/ingestion-repository";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const GONE_MESSAGE = "This email is no longer stored. Add the purchase by hand or import its statement.";

export interface UnparsedEmail {
  messageId: string;
  receivedAt: string;
  reason: string;
}

export interface ReviewMessageStore {
  getMessage(userId: string, messageId: string): Promise<{ messageId: string; status: string; reason?: string; receivedAt: string; claimedAt?: string } | undefined>;
  updateMessage(userId: string, message: Record<string, unknown>): Promise<void>;
  deleteUnparsed(userId: string, entry: { messageId: string; receivedAt: string }): Promise<void>;
  listUnparsed(userId: string): Promise<UnparsedEmail[]>;
}

export interface ReviewPipeline {
  reprocessFromStore(userId: string, messageId: string, receivedAt?: string): Promise<{ status: string; reason?: string; transactionId?: string }>;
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

  /**
   * Retries an email that was not understood (01-S08c, research R7). The `UNPARSED#` entry is
   * removed only once the retry ends `imported` or `rejected`; a still-`unparsed` outcome has
   * rewritten it with the new reason. If reprocessing throws, the record goes back to
   * `unparsed` with its reason and the entry stays, so the email is still listed and can be
   * retried: the script will not send it again (T179, analyze I6).
   */
  async retry(userId: string, messageId: string): Promise<{ status: string; reason?: string; transactionId?: string }> {
    const message = await this.deps.ingestion.getMessage(userId, messageId);
    if (!message) throw new NotFoundError("That email no longer exists.");
    if (message.status !== "unparsed" && !isStuckRetry(message)) throw new ConflictError("Nothing to retry.");
    if (Date.now() - new Date(message.receivedAt).getTime() > THIRTY_DAYS_MS) {
      await this.deps.ingestion.deleteUnparsed(userId, message);
      throw new GoneError(GONE_MESSAGE);
    }
    const { reason, receivedAt } = message;
    await this.deps.ingestion.updateMessage(userId, { messageId, status: "processing", reason, receivedAt, claimedAt: new Date().toISOString() });
    let result: { status: string; reason?: string; transactionId?: string };
    try {
      result = await this.deps.pipeline.reprocessFromStore(userId, messageId, receivedAt);
    } catch (e) {
      // If this write fails too, the record stays `processing` with its reason, and
      // isStuckRetry lets the user retry it after a minute.
      await this.deps.ingestion.updateMessage(userId, { messageId, status: "unparsed", reason, receivedAt }).catch(() => undefined);
      // Its stored email was deleted (Disconnect or "Delete them now"): gone, as one past 30
      // days is, so the entry goes and the inbox stops listing it (006 research R2).
      if (e instanceof MissingObjectError) {
        await this.deps.ingestion.deleteUnparsed(userId, message);
        throw new GoneError(GONE_MESSAGE);
      }
      throw e;
    }
    if (result.status !== "unparsed") await this.deps.ingestion.deleteUnparsed(userId, message);
    return result;
  }
}

/**
 * A retry's `processing` record keeps the email's reason; one older than a minute belongs to a
 * request that has ended (`ApiFn` stops at 15 s), so it can be retried (T154, T179). The
 * script's own claim has no reason and is not retryable.
 */
function isStuckRetry(message: { status: string; reason?: string; claimedAt?: string }): boolean {
  if (message.status !== "processing" || !message.reason || !message.claimedAt) return false;
  return Date.now() - new Date(message.claimedAt).getTime() > STUCK_MESSAGE_MS;
}
