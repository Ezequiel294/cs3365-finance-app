import { NewImport } from "@shared/schemas/import";
import type { ImportJob } from "@shared/types";
import { ulid } from "ulid";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import type { IngestionRepository } from "../repositories/ingestion-repository";
import type { RawObjectStore } from "../repositories/raw-object-store";
import type { ReferenceStore } from "../repositories/reference-repository";

const MIB = 1024 * 1024;

export interface ImportStart {
  importId: string;
  upload: { url: string; fields: Record<string, string> };
}

export interface ImportServiceDeps {
  ingestion: Pick<IngestionRepository, "claimFile" | "putImport" | "getImport">;
  reference: Pick<ReferenceStore, "getAccount">;
  raw: Pick<RawObjectStore, "presignCsvUpload">;
  newId?: () => string;
}

/** Starts an import and reads its result (class diagram 5a, contracts/api.md). */
export class ImportService {
  private readonly newId: () => string;
  constructor(private readonly deps: ImportServiceDeps) {
    this.newId = deps.newId ?? ulid;
  }

  async createImport(userId: string, accountId: string, sha256: string, size: number): Promise<ImportStart> {
    if (!(await this.deps.reference.getAccount(userId, accountId))) throw new NotFoundError("That account no longer exists.");
    if (size < 1 || size > MIB) throw new ValidationError("Check the file.", { size: size < 1 ? "The file is empty." : "The file is larger than 1 MB." });

    const importId = this.newId();
    const claim = await this.deps.ingestion.claimFile(userId, sha256, importId);
    if (!claim.ok) throw new ConflictError("This file was already imported.", { importId: claim.importId });

    await this.deps.ingestion.putImport(userId, {
      id: importId,
      accountId,
      fileHash: sha256,
      fileName: "statement.csv",
      status: "UPLOADING",
      imported: 0,
      transfers: 0,
      merged: 0,
      skipped: 0,
      rowErrors: [],
    } as ImportJob);

    const upload = await this.deps.raw.presignCsvUpload(userId, importId, MIB);
    return { importId, upload: { url: upload.url, fields: upload.fields } };
  }

  async getImport(userId: string, id: string): Promise<ImportJob | undefined> {
    return this.deps.ingestion.getImport(userId, id);
  }
}

/** Validates `POST /api/imports` and keeps the file name. */
export function parseNewImport(input: unknown): NewImport {
  return NewImport.parse(input);
}
