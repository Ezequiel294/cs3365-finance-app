import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost, type PresignedPost } from "@aws-sdk/s3-presigned-post";
import { MissingObjectError } from "../errors";

/** One stored alert email: its key and when it was stored (006 research R1). */
export interface RawObject {
  key: string;
  lastModified: string;
}

/** The private `raw-ingest` bucket (class diagram 3c). */
export class RawObjectStore {
  constructor(private readonly bucket: string, private readonly client: S3Client = new S3Client({})) {}

  /** A presigned POST limited to the import key, 1 byte to `maxBytes`, 5 minutes (FR of 01-S02). */
  async presignCsvUpload(userId: string, importId: string, maxBytes: number): Promise<PresignedPost> {
    const key = `imports/${userId}/${importId}.csv`;
    return createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [["content-length-range", 1, maxBytes], ["eq", "$key", key]],
      Fields: { key },
      Expires: 300,
    });
  }

  /** Stores a raw email under raw/<userId>/<messageId>.eml and returns the key. */
  async putRawEmail(userId: string, messageId: string, mime: string | Uint8Array): Promise<string> {
    const key = `raw/${userId}/${messageId}.eml`;
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: typeof mime === "string" ? mime : Buffer.from(mime) }));
    return key;
  }

  /** The object's bytes; `MissingObjectError` when it no longer exists (006 research R2). */
  async getObject(key: string): Promise<Uint8Array> {
    try {
      const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return await out.Body!.transformToByteArray();
    } catch (e) {
      if ((e as { name?: string })?.name === "NoSuchKey") throw new MissingObjectError(key);
      throw e;
    }
  }

  /** Every object under raw/<userId>/, following each continuation token (006 research R1). */
  async listRawEmails(userId: string): Promise<RawObject[]> {
    const objects: RawObject[] = [];
    let token: string | undefined;
    do {
      const out = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: `raw/${userId}/`, ContinuationToken: token }));
      for (const o of out.Contents ?? []) if (o.Key) objects.push({ key: o.Key, lastModified: (o.LastModified ?? new Date(0)).toISOString() });
      token = out.IsTruncated ? out.NextContinuationToken : undefined;
    } while (token);
    return objects;
  }

  /**
   * Deletes the keys with `DeleteObjects`, 1,000 a call, `Quiet` so the response lists only the
   * failures. Returns the keys not deleted, including every key of a call that failed (R2).
   */
  async deleteObjects(keys: string[]): Promise<string[]> {
    const failed: string[] = [];
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      try {
        const out = await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }));
        for (const e of out.Errors ?? []) if (e.Key) failed.push(e.Key);
      } catch {
        failed.push(...batch);
      }
    }
    return failed;
  }
}
