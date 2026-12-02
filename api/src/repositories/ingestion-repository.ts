import type { ImportJob } from "@shared/types";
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
}
