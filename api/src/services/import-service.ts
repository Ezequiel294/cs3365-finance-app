import { NewImport } from "@shared/schemas/import";
import type { ImportJob } from "@shared/types";
import { ulid } from "ulid";
import { SystemClock, type Clock } from "../clock";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { STUCK_PROCESSING_MS, STUCK_UPLOAD_MS, type IngestionRepository } from "../repositories/ingestion-repository";
import type { RawObjectStore } from "../repositories/raw-object-store";
import type { ReferenceStore } from "../repositories/reference-repository";

const MIB = 1024 * 1024;

/** Why a job stopped (data-model.md ImportJob.updatedAt). */
export const INTERRUPTED_REASON = "The import stopped before it finished. Import the file again; rows already saved are skipped.";
export const NOT_UPLOADED_REASON = "The file was not uploaded. Choose it again.";
export const UPLOAD_FAILED_REASON = "The file could not be uploaded. Try again.";

export interface ImportStart {
  importId: string;
  upload: { url: string; fields: Record<string, string> };
}

export interface ImportServiceDeps {
  ingestion: Pick<IngestionRepository, "claimFile" | "putImport" | "getImport" | "updateImport" | "setFileStatus">;
  reference: Pick<ReferenceStore, "getAccount">;
  raw: Pick<RawObjectStore, "presignCsvUpload">;
  newId?: () => string;
  clock?: Clock;
}

/** Starts an import and reads its result (class diagram 5a, contracts/api.md). */
export class ImportService {
  private readonly newId: () => string;
  private readonly clock: Clock;
  constructor(private readonly deps: ImportServiceDeps) {
    this.newId = deps.newId ?? ulid;
    this.clock = deps.clock ?? new SystemClock();
  }

  async createImport(userId: string, accountId: string, sha256: string, size: number, fileName = "statement.csv"): Promise<ImportStart> {
    if (!(await this.deps.reference.getAccount(userId, accountId))) throw new NotFoundError("That account no longer exists.");
    if (size < 1 || size > MIB) throw new ValidationError("Check the file.", { size: size < 1 ? "The file is empty." : "The file is larger than 1 MB." });

    const importId = this.newId();
    const now = this.clock.now();
    const claim = await this.deps.ingestion.claimFile(userId, sha256, importId, now);
    if (!claim.ok) throw new ConflictError("This file was already imported.", { importId: claim.importId });

    await this.deps.ingestion.putImport(userId, {
      id: importId,
      accountId,
      fileHash: sha256,
      fileName,
      status: "UPLOADING",
      imported: 0,
      transfers: 0,
      merged: 0,
      skipped: 0,
      rowErrors: [],
      updatedAt: now.toISOString(),
    } as ImportJob);

    const upload = await this.deps.raw.presignCsvUpload(userId, importId, MIB);
    return { importId, upload: { url: upload.url, fields: upload.fields } };
  }

  /** The job, with one stuck in UPLOADING or PROCESSING reported as FAILED (FR-017). */
  async getImport(userId: string, id: string): Promise<ImportJob | undefined> {
    const job = await this.deps.ingestion.getImport(userId, id);
    if (!job?.updatedAt) return job;
    const age = this.clock.now().getTime() - new Date(job.updatedAt).getTime();
    if (job.status === "PROCESSING" && age > STUCK_PROCESSING_MS) return { ...job, status: "FAILED", failureReason: INTERRUPTED_REASON };
    if (job.status === "UPLOADING" && age > STUCK_UPLOAD_MS) return { ...job, status: "FAILED", failureReason: NOT_UPLOADED_REASON };
    return job;
  }

  /** The browser could not upload the file: the job and its file claim become FAILED (contracts/api.md). */
  async markUploadFailed(userId: string, id: string): Promise<ImportJob> {
    const job = await this.deps.ingestion.getImport(userId, id);
    if (!job) throw new NotFoundError("That import no longer exists.");
    if (job.status !== "UPLOADING") throw new ConflictError("This import is no longer waiting for its file.");
    const at = this.clock.now().toISOString();
    const failed: ImportJob = { ...job, status: "FAILED", failureReason: UPLOAD_FAILED_REASON, updatedAt: at };
    await this.deps.ingestion.updateImport(userId, failed);
    await this.deps.ingestion.setFileStatus(userId, job.fileHash, "FAILED", at);
    return failed;
  }
}

/** Validates `POST /api/imports` and keeps the file name. */
export function parseNewImport(input: unknown): NewImport {
  return NewImport.parse(input);
}
