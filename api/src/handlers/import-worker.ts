import type { S3Event } from "aws-lambda";
import { ServiceFactory } from "../factory";
import { logger } from "../logger";

const factory = new ServiceFactory();

/** `ImportWorkerFn`: started by an `imports/*.csv` object creation (class diagram 3a). */
export async function handler(event: S3Event): Promise<void> {
  for (const record of event.Records) {
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    const match = key.match(/^imports\/([^/]+)\/([^/]+)\.csv$/);
    if (!match) continue;
    const [, userId, importId] = match;
    try {
      const job = await factory.ingestPipeline().processCsv(userId, importId);
      logger.info("import processed", { status: job.status, imported: job.imported, transfers: job.transfers, skipped: job.skipped });
    } catch (e) {
      logger.requestFailed(e, { method: "S3", route: "imports" });
      throw e;
    }
  }
}
