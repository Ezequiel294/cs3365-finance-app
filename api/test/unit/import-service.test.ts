import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../../src/errors";
import { ImportService } from "../../src/services/import-service";
import { account, FakeReference } from "../helpers/fake-reference";

const USER = "user-1";

class FakeImportStore {
  files = new Map<string, { importId: string; status: string }>();
  imports = new Map<string, unknown>();

  async claimFile(userId: string, sha256: string, importId: string) {
    const existing = this.files.get(sha256);
    if (existing && existing.status !== "FAILED") return { ok: false, importId: existing.importId };
    this.files.set(sha256, { importId, status: "UPLOADING" });
    return { ok: true };
  }
  async putImport(userId: string, job: { id: string }) {
    this.imports.set(job.id, job);
  }
  async getImport(userId: string, id: string) {
    return this.imports.get(id);
  }
  async updateImport(userId: string, job: { id: string }) {
    this.imports.set(job.id, job);
  }
  async setFileStatus(userId: string, sha256: string, status: string) {
    const f = this.files.get(sha256);
    if (f) f.status = status;
  }
  setFileDone(sha: string) {
    const f = this.files.get(sha);
    if (f) f.status = "DONE";
  }
}

class FakeRaw {
  last?: { userId: string; importId: string; maxBytes: number };
  async presignCsvUpload(userId: string, importId: string, maxBytes: number) {
    this.last = { userId, importId, maxBytes };
    return { url: "https://bucket", fields: { key: `imports/${userId}/${importId}.csv` } };
  }
}

let ref: FakeReference;
let store: FakeImportStore;
let raw: FakeRaw;
let service: ImportService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seed(USER, account({ id: "acc-1" }));
  store = new FakeImportStore();
  raw = new FakeRaw();
  service = new ImportService({ ingestion: store as never, reference: ref, raw: raw as never, newId: () => "imp-1" });
});

describe("ImportService.createImport", () => {
  it("requires the account to exist", async () => {
    await expect(service.createImport(USER, "missing", "sha", 10)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns a presigned POST limited to the import key, 1 MiB, for a new file", async () => {
    const result = await service.createImport(USER, "acc-1", "sha-new", 1000);
    expect(result).toMatchObject({ importId: "imp-1" });
    expect(result.upload.fields.key).toBe("imports/user-1/imp-1.csv");
    expect(raw.last).toMatchObject({ maxBytes: 1024 * 1024 });
  });

  it("refuses a size over 1 MiB or of zero", async () => {
    await expect(service.createImport(USER, "acc-1", "sha", 0)).rejects.toBeInstanceOf(ValidationError);
    await expect(service.createImport(USER, "acc-1", "sha", 1024 * 1024 + 1)).rejects.toBeInstanceOf(ValidationError);
  });

  it("returns 409 with the import id when the file was already imported (DONE)", async () => {
    await service.createImport(USER, "acc-1", "sha-dup", 1000);
    store.setFileDone("sha-dup");
    const error = await service.createImport(USER, "acc-1", "sha-dup", 1000).then(() => null, (e) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).extra).toEqual({ importId: "imp-1" });
  });

  it("re-claims a file whose previous import FAILED", async () => {
    store.files.set("sha-failed", { importId: "old", status: "FAILED" });
    await expect(service.createImport(USER, "acc-1", "sha-failed", 1000)).resolves.toMatchObject({ importId: "imp-1" });
  });
});

describe("ImportService upload failures and stuck jobs (T150, FR-017)", () => {
  function withClock(now: string) {
    return new ImportService({ ingestion: store as never, reference: ref, raw: raw as never, newId: () => "imp-1", clock: { now: () => new Date(now), today: () => now.slice(0, 10) } });
  }

  it("marks an UPLOADING job and its file FAILED when the upload fails, so the file can be chosen again", async () => {
    const s = withClock("2026-12-02T12:00:00.000Z");
    await s.createImport(USER, "acc-1", "sha-up", 1000);
    const job = await s.markUploadFailed(USER, "imp-1");
    expect(job).toMatchObject({ status: "FAILED", failureReason: "The file could not be uploaded. Try again." });
    expect(store.files.get("sha-up")!.status).toBe("FAILED");
    await expect(s.createImport(USER, "acc-1", "sha-up", 1000)).resolves.toMatchObject({ importId: "imp-1" });
  });

  it("refuses an upload failure for a job that is not UPLOADING, and an unknown job", async () => {
    const s = withClock("2026-12-02T12:00:00.000Z");
    store.imports.set("imp-9", { id: "imp-9", fileHash: "x", status: "DONE" });
    await expect(s.markUploadFailed(USER, "imp-9")).rejects.toBeInstanceOf(ConflictError);
    await expect(s.markUploadFailed(USER, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("reports a job stuck in PROCESSING for over 2 minutes, or UPLOADING for over 5, as FAILED", async () => {
    const s = withClock("2026-12-02T12:00:00.000Z");
    store.imports.set("p", { id: "p", status: "PROCESSING", updatedAt: "2026-12-02T11:57:00.000Z" });
    store.imports.set("u", { id: "u", status: "UPLOADING", updatedAt: "2026-12-02T11:54:00.000Z" });
    store.imports.set("ok", { id: "ok", status: "PROCESSING", updatedAt: "2026-12-02T11:59:30.000Z" });
    expect(await s.getImport(USER, "p")).toMatchObject({ status: "FAILED", failureReason: "The import stopped before it finished. Import the file again; rows already saved are skipped." });
    expect(await s.getImport(USER, "u")).toMatchObject({ status: "FAILED", failureReason: "The file was not uploaded. Choose it again." });
    expect(await s.getImport(USER, "ok")).toMatchObject({ status: "PROCESSING" });
  });
});

describe("ImportService.createImport file name (T168, data-model.md ImportJob.fileName)", () => {
  it("stores the uploaded file's name", async () => {
    await service.createImport(USER, "acc-1", "sha-name", 1000, "Transacciones del mes.csv");
    expect((store.imports.get("imp-1") as { fileName: string }).fileName).toBe("Transacciones del mes.csv");
  });
});
