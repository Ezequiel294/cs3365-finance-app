import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost, type PresignedPost } from "@aws-sdk/s3-presigned-post";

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

  async getObject(key: string): Promise<Uint8Array> {
    const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return out.Body!.transformToByteArray();
  }
}
