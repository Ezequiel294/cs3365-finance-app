import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, NoSuchKey, S3Client } from "@aws-sdk/client-s3";
import { mockClient } from "aws-sdk-client-mock";
import { beforeEach, describe, expect, it } from "vitest";
import { MissingObjectError } from "../../src/errors";
import { RawObjectStore } from "../../src/repositories/raw-object-store";

// 006 T008: listing and deleting the held emails of one user (research R1, R2).
const s3 = mockClient(S3Client);
const store = () => new RawObjectStore("raw-bucket", new S3Client({ region: "us-east-2" }));

beforeEach(() => s3.reset());

describe("RawObjectStore.listRawEmails (research R1)", () => {
  it("lists only raw/<userId>/, follows every continuation token, and returns each key with its LastModified", async () => {
    const t1 = new Date("2026-11-04T10:00:00Z");
    const t2 = new Date("2026-12-01T10:00:00Z");
    s3.on(ListObjectsV2Command)
      .resolvesOnce({ Contents: [{ Key: "raw/u1/a.eml", LastModified: t1 }], IsTruncated: true, NextContinuationToken: "page-2" })
      .resolvesOnce({ Contents: [{ Key: "raw/u1/b.eml", LastModified: t2 }], IsTruncated: false });
    const objects = await store().listRawEmails("u1");
    expect(objects).toEqual([{ key: "raw/u1/a.eml", lastModified: t1.toISOString() }, { key: "raw/u1/b.eml", lastModified: t2.toISOString() }]);
    const inputs = s3.commandCalls(ListObjectsV2Command).map((c) => c.args[0].input);
    expect(inputs).toHaveLength(2);
    for (const i of inputs) expect(i).toMatchObject({ Bucket: "raw-bucket", Prefix: "raw/u1/" });
    expect(inputs[0].ContinuationToken).toBeUndefined();
    expect(inputs[1].ContinuationToken).toBe("page-2");
  });

  it("returns an empty list for a user with no held email", async () => {
    s3.on(ListObjectsV2Command).resolves({ KeyCount: 0 });
    expect(await store().listRawEmails("u1")).toEqual([]);
  });

  it("lets a failed listing throw", async () => {
    s3.on(ListObjectsV2Command).rejects(new Error("AccessDenied"));
    await expect(store().listRawEmails("u1")).rejects.toThrow();
  });
});

describe("RawObjectStore.deleteObjects (research R2)", () => {
  it("sends DeleteObjects with Quiet: true in batches of 1,000 and returns the keys of the response's Errors", async () => {
    const keys = Array.from({ length: 2001 }, (_, i) => `raw/u1/${i}.eml`);
    s3.on(DeleteObjectsCommand).callsFake((input) => {
      const batch = input.Delete.Objects as { Key: string }[];
      return batch.some((o) => o.Key === "raw/u1/1500.eml") ? { Errors: [{ Key: "raw/u1/1500.eml", Code: "InternalError" }] } : {};
    });
    const failed = await store().deleteObjects(keys);
    const inputs = s3.commandCalls(DeleteObjectsCommand).map((c) => c.args[0].input);
    expect(inputs.map((i) => i.Delete!.Objects!.length)).toEqual([1000, 1000, 1]);
    for (const i of inputs) expect(i).toMatchObject({ Bucket: "raw-bucket", Delete: { Quiet: true } });
    expect(inputs.flatMap((i) => i.Delete!.Objects!.map((o) => o.Key))).toEqual(keys);
    expect(failed).toEqual(["raw/u1/1500.eml"]);
  });

  it("returns every key of a batch whose call fails", async () => {
    s3.on(DeleteObjectsCommand).rejects(new Error("SlowDown"));
    expect(await store().deleteObjects(["raw/u1/a.eml", "raw/u1/b.eml"])).toEqual(["raw/u1/a.eml", "raw/u1/b.eml"]);
  });

  it("sends nothing for no keys", async () => {
    expect(await store().deleteObjects([])).toEqual([]);
    expect(s3.commandCalls(DeleteObjectsCommand)).toHaveLength(0);
  });
});

describe("RawObjectStore.getObject of a missing key (research R2)", () => {
  it("throws MissingObjectError for S3's NoSuchKey", async () => {
    s3.on(GetObjectCommand).rejects(new NoSuchKey({ message: "The specified key does not exist.", $metadata: {} }));
    await expect(store().getObject("raw/u1/gone.eml")).rejects.toBeInstanceOf(MissingObjectError);
  });

  it("lets any other error through unchanged", async () => {
    s3.on(GetObjectCommand).rejects(Object.assign(new Error("denied"), { name: "AccessDenied" }));
    const error = await store().getObject("raw/u1/a.eml").catch((e) => e);
    expect(error).not.toBeInstanceOf(MissingObjectError);
    expect(error.name).toBe("AccessDenied");
  });
});
