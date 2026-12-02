import { ConflictError, GoneError, NotFoundError } from "../errors";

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

export interface ReviewList {
  duplicates: unknown[];
  unparsed: UnparsedEmail[];
  count: number;
}

export interface ReviewServiceDeps {
  ingestion: ReviewMessageStore;
  pipeline: ReviewPipeline;
}

/** The review inbox: unparsed emails and (from US8) possible duplicates (class diagram 5b). */
export class ReviewService {
  constructor(private readonly deps: ReviewServiceDeps) {}

  async list(userId: string): Promise<ReviewList> {
    const unparsed = await this.deps.ingestion.listUnparsed(userId);
    return { duplicates: [], unparsed, count: unparsed.length };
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
