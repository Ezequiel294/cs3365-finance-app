import type { ImportJob } from "@shared/types";
import type { Connection } from "../services/connection-service";
import { isConditionFailure, strip, type DynamoStore, type TransactItem } from "./dynamo-store";
import { Keys } from "./keys";

/** The `Ingestion` table (data-model.md). Stories add the keys they use. */
export class IngestionRepository {
  constructor(private readonly store: DynamoStore, private readonly table: string) {}

  private pk(userId: string) {
    return Keys.user(userId);
  }

  /**
   * Claims a file for an import. `attribute_not_exists(PK) OR status = FAILED`, so a file whose
   * last import failed can be imported again; a done file returns its import id (FR-017).
   */
  async claimFile(userId: string, sha256: string, importId: string): Promise<{ ok: true } | { ok: false; importId: string }> {
    try {
      await this.store.put(
        this.table,
        { PK: this.pk(userId), SK: Keys.file(sha256), importId, status: "UPLOADING" },
        { expression: "attribute_not_exists(SK) OR #status = :failed", names: { "#status": "status" }, values: { ":failed": "FAILED" } },
      );
      return { ok: true };
    } catch (e) {
      if (!isConditionFailure(e)) throw e;
      const existing = await this.store.get(this.table, { PK: this.pk(userId), SK: Keys.file(sha256) });
      return { ok: false, importId: (existing?.importId as string) ?? "" };
    }
  }

  async setFileStatus(userId: string, sha256: string, status: string): Promise<void> {
    await this.store.update(this.table, { PK: this.pk(userId), SK: Keys.file(sha256) }, "SET #status = :s", { names: { "#status": "status" }, values: { ":s": status } });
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
  /** Message claim: the permanent record an email was processed, no TTL (data-model.md). */
  async claimMessage(userId: string, messageId: string): Promise<boolean> {
    try {
      await this.store.put(
        this.table,
        { PK: this.pk(userId), SK: Keys.message(messageId), status: "processing" },
        { expression: "attribute_not_exists(SK)" },
      );
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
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
    await this.store.update(this.table, { PK: this.pk(userId), SK: Keys.unparsed(entry.receivedAt, entry.messageId) }, "REMOVE reason", {});
  }

  /** Unparsed entries newer than 30 days (research R7). */
  async listUnparsed(userId: string): Promise<{ messageId: string; reason: string; receivedAt: string }[]> {
    const items = await this.store.query(this.table, "PK = :pk AND begins_with(SK, :sk)", {
      values: { ":pk": this.pk(userId), ":sk": Keys.unparsedPrefix },
      all: true,
    });
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return items
      .map((i) => strip<{ messageId: string; reason: string; receivedAt: string }>(i)!)
      .filter((e) => new Date(e.receivedAt).getTime() >= cutoff);
  }

  async getToken(hash: string): Promise<{ userId: string; connectionId: string } | undefined> {
    return strip<{ userId: string; connectionId: string }>(await this.store.get(this.table, { PK: Keys.token(hash), SK: "TOKEN" }));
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
    const items: TransactItem[] = [
      { Put: { TableName: this.table, Item: { PK: this.pk(userId), SK: Keys.connection(connection.id), userId, ...connection } } },
    ];
    if (deleteTokenHash) items.push({ Delete: { TableName: this.table, Key: { PK: Keys.token(deleteTokenHash), SK: "TOKEN" } } });
    if (putToken) items.push({ Put: { TableName: this.table, Item: { PK: Keys.token(putToken.hash), SK: "TOKEN", userId: putToken.userId, connectionId: putToken.connectionId } } });
    await this.store.transactWrite(items);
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
