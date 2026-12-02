import type { ImportJob } from "@shared/types";

/** In-memory stand-in for the parts of IngestionRepository the import pipeline uses. */
export class FakeIngestion {
  readonly imports = new Map<string, ImportJob>();
  readonly fileStatus = new Map<string, string>();

  key(userId: string, id: string) {
    return `${userId}#${id}`;
  }

  async getImport(userId: string, id: string) {
    const j = this.imports.get(this.key(userId, id));
    return j ? structuredClone(j) : undefined;
  }

  async putImport(userId: string, job: ImportJob) {
    this.imports.set(this.key(userId, job.id), structuredClone(job));
  }

  async updateImport(userId: string, job: ImportJob) {
    this.imports.set(this.key(userId, job.id), structuredClone(job));
  }

  async setFileStatus(userId: string, sha256: string, status: string) {
    this.fileStatus.set(this.key(userId, sha256), status);
  }

  rowClaimItem(userId: string, fingerprint: string) {
    return { kind: "rowclaim" as const, userId, fingerprint };
  }
}
