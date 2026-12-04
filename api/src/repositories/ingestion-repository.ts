import type { ImportJob } from "@shared/types";
import type { Connection, ConnectionWrite } from "../services/connection-service";
import { isConditionFailure, strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** An `UPLOADING` claim older than the upload link (5 minutes) is stuck (data-model.md FileClaim). */
export const STUCK_UPLOAD_MS = 5 * 60 * 1000;
/** A `PROCESSING` claim older than this is stuck: `ImportWorkerFn` stops at 60 s. */
export const STUCK_PROCESSING_MS = 2 * 60 * 1000;
/** A `processing` message claim older than this is stuck: `ApiFn` stops at 15 s (data-model.md MessageClaim). */
export const STUCK_MESSAGE_MS = 60 * 1000;

/** The `Ingestion` table (data-model.md). Stories add the keys they use. */
export class IngestionRepository {
  constructor(private readonly store: DynamoStore, private readonly table: string) {}

  private pk(userId: string) {
    return Keys.user(userId);
  }

  /**
   * Claims a file for an import. A new file, one whose last import FAILED, or one whose claim is
   * stuck (UPLOADING over 5 minutes, PROCESSING over 2, or not DONE and without a time) can be
   * imported again; a done or running file returns its import id (FR-017, data-model.md).
   */
  async claimFile(userId: string, sha256: string, importId: string, now: Date = new Date()): Promise<{ ok: true } | { ok: false; importId: string }> {
    try {
      await this.store.put(
        this.table,
        { PK: this.pk(userId), SK: Keys.file(sha256), importId, status: "UPLOADING", updatedAt: now.toISOString() },
        {
          expression:
            "attribute_not_exists(SK) OR #status = :failed OR (#status = :uploading AND #at < :uploadCutoff) OR (#status = :processing AND #at < :processingCutoff) OR (#status <> :done AND attribute_not_exists(#at))",
          names: { "#status": "status", "#at": "updatedAt" },
          values: {
            ":failed": "FAILED",
            ":uploading": "UPLOADING",
            ":processing": "PROCESSING",
            ":done": "DONE",
            ":uploadCutoff": new Date(now.getTime() - STUCK_UPLOAD_MS).toISOString(),
            ":processingCutoff": new Date(now.getTime() - STUCK_PROCESSING_MS).toISOString(),
          },
        },
      );
      return { ok: true };
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
      const existing = await this.store.get(this.table, { PK: this.pk(userId), SK: Keys.file(sha256) });
      return { ok: false, importId: (existing?.importId as string) ?? "" };
    }
  }

  async setFileStatus(userId: string, sha256: string, status: string, at: string = new Date().toISOString()): Promise<void> {
    await this.store.update(this.table, { PK: this.pk(userId), SK: Keys.file(sha256) }, "SET #status = :s, updatedAt = :at", { names: { "#status": "status" }, values: { ":s": status, ":at": at } });
  }

  async putImport(userId: string, job: ImportJob): Promise<void> {
    await this.store.put(this.table, { PK: this.pk(userId), SK: Keys.importJob(job.id), ...job });
  }

  async updateImport(userId: string, job: ImportJob): Promise<void> {
    await this.store.put(this.table, { PK: this.pk(userId), SK: Keys.importJob(job.id), ...job });
  }

  async getImport(userId: string, id: string): Promise<ImportJob | undefined> {
    return strip<ImportJob>(await this.store.get(this.table, { PK: this.pk(userId), SK: Keys.importJob(id) }));
  }

  /** A conditional put of the row fingerprint, written with the row's transaction (FR-017). */
  rowClaimItem(userId: string, fingerprint: string): TransactItem {
    return {
      Put: {
        TableName: this.table,
        Item: { PK: this.pk(userId), SK: Keys.rowFingerprint(fingerprint) },
        ConditionExpression: "attribute_not_exists(SK)",
      },
    };
  }
  /**
   * Message claim: the permanent record an email was processed, no TTL (data-model.md). A claim
   * still `processing` after a minute belongs to a request that has ended, so it is taken back.
   */
  async claimMessage(userId: string, messageId: string, now: Date = new Date()): Promise<boolean> {
    try {
      await this.store.put(
        this.table,
        { PK: this.pk(userId), SK: Keys.message(messageId), status: "processing", claimedAt: now.toISOString() },
        {
          expression: "attribute_not_exists(SK) OR (#status = :processing AND (attribute_not_exists(claimedAt) OR claimedAt < :cutoff))",
          names: { "#status": "status" },
          values: { ":processing": "processing", ":cutoff": new Date(now.getTime() - STUCK_MESSAGE_MS).toISOString() },
        },
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  }

  /** Deletes a claim still `processing` after processing threw, so the resend is processed (FR-021). */
  async releaseMessage(userId: string, messageId: string): Promise<void> {
    try {
      await this.store.delete(this.table, { PK: this.pk(userId), SK: Keys.message(messageId) }, { expression: "#status = :processing", names: { "#status": "status" }, values: { ":processing": "processing" } });
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
    }
  }

  async getMessage(userId: string, messageId: string): Promise<{ messageId: string; status: string; reason?: string; transactionId?: string; receivedAt: string } | undefined> {
    return strip(await this.store.get(this.table, { PK: this.pk(userId), SK: Keys.message(messageId) })) as
      | { messageId: string; status: string; reason?: string; transactionId?: string; receivedAt: string }
      | undefined;
  }

  async updateMessage(userId: string, message: { messageId: string; status: string; reason?: string; transactionId?: string; receivedAt?: string }): Promise<void> {
    await this.store.put(this.table, { PK: this.pk(userId), SK: Keys.message(message.messageId), ...message });
  }

  async putUnparsed(userId: string, entry: { messageId: string; reason: string; receivedAt: string; ttl: number }): Promise<void> {
    await this.store.put(this.table, { PK: this.pk(userId), SK: Keys.unparsed(entry.receivedAt, entry.messageId), ...entry });
  }

  async deleteUnparsed(userId: string, entry: { messageId: string; receivedAt: string }): Promise<void> {
    await this.store.delete(this.table, { PK: this.pk(userId), SK: Keys.unparsed(entry.receivedAt, entry.messageId) });
  }

  /** Unparsed entries newer than 30 days (research R7). */
  async listUnparsed(userId: string): Promise<{ messageId: string; reason: string; receivedAt: string }[]> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": this.pk(userId), ":sk": Keys.unparsedPrefix },
      all: true,
    });
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return items
      .map((i) => strip<{ messageId: string; reason?: string; receivedAt: string }>(i)!)
      // An entry without a reason is what an earlier retry left behind (it removed only the reason).
      .filter((e): e is { messageId: string; reason: string; receivedAt: string } => Boolean(e.reason) && new Date(e.receivedAt).getTime() >= cutoff);
  }

  /**
   * Read with `ConsistentRead`, so a key deleted by revoke is refused on the very next request
   * (006 research R5, FR-008).
   */
  async getToken(hash: string): Promise<{ userId: string; connectionId: string } | undefined> {
    return strip<{ userId: string; connectionId: string }>(await this.store.get(this.table, { PK: Keys.token(hash), SK: "TOKEN" }, { consistent: true }));
  }

  /**
   * Deletes every `UNPARSED#` entry of the user, with or without a reason, and returns how many
   * are left (006 research R2). Never touches `MSG#`, the record that an email was processed.
   */
  async deleteUnparsedAll(userId: string): Promise<number> {
    const keys = await this.unparsedKeys(userId);
    if (!keys.length) return 0;
    return (await this.store.batchDelete(this.table, keys)).length;
  }

  /** How many UNPARSED# entries the user has, the ones deleteUnparsedAll deletes (006 T032). */
  async countUnparsed(userId: string): Promise<number> {
    return (await this.unparsedKeys(userId)).length;
  }

  private async unparsedKeys(userId: string): Promise<{ PK: string; SK: string }[]> {
    const pk = this.pk(userId);
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": pk, ":sk": Keys.unparsedPrefix },
      all: true,
    });
    return items
      .map((i) => ({ PK: i.PK as string, SK: i.SK as string }))
      .filter((k) => k.PK === pk && typeof k.SK === "string" && k.SK.startsWith(Keys.unparsedPrefix));
  }

  async listConnections(userId: string): Promise<Connection[]> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": this.pk(userId), ":sk": Keys.connectionPrefix },
      all: true,
    });
    return items.map((i) => strip<Connection>(i)!);
  }

  /** Writes a connection and, atomically, puts and/or deletes its token (research R8). */
  async writeConnection(connection: Connection, putToken?: { hash: string; userId: string; connectionId: string }, deleteTokenHash?: string): Promise<void> {
    const userId = putToken?.userId ?? (connection as { userId?: string }).userId;
    if (!userId) throw new Error("writeConnection needs a userId");
    await this.store.transactWrite(this.connectionItems(userId, { connection, putToken, deleteTokenHash }));
  }

  /** Several connections and their tokens in one TransactWriteItems (createGmail, research R8). */
  async writeConnections(userId: string, writes: ConnectionWrite[]): Promise<void> {
    await this.store.transactWrite(writes.flatMap((w) => this.connectionItems(userId, w)));
  }

  private connectionItems(userId: string, { connection, putToken, deleteTokenHash }: ConnectionWrite): TransactItem[] {
    const items: TransactItem[] = [
      { Put: { TableName: this.table, Item: { PK: this.pk(userId), SK: Keys.connection(connection.id), ...connection, userId } } },
    ];
    if (deleteTokenHash) items.push({ Delete: { TableName: this.table, Key: { PK: Keys.token(deleteTokenHash), SK: "TOKEN" } } });
    if (putToken) items.push({ Put: { TableName: this.table, Item: { PK: Keys.token(putToken.hash), SK: "TOKEN", userId: putToken.userId, connectionId: putToken.connectionId } } });
    return items;
  }

  async touchConnection(userId: string, connectionId: string, at: string): Promise<void> {
    await this.store.update(
      this.table,
      { PK: this.pk(userId), SK: Keys.connection(connectionId) },
      "SET lastSeenAt = :at, #status = if_not_exists(#status, :active)",
      { names: { "#status": "status" }, values: { ":at": at, ":active": "active" } },
    );
    // Move pending → active explicitly (if_not_exists only fills a missing value).
    await this.store.update(
      this.table,
      { PK: this.pk(userId), SK: Keys.connection(connectionId) },
      "SET #status = :active",
      { names: { "#status": "status" }, values: { ":active": "active", ":pending": "pending" } },
      "#status = :pending",
    ).catch(() => undefined);
  }
}
