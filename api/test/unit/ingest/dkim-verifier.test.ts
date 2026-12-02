import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DkimVerifier } from "../../../src/ingest/dkim-verifier";
import { ServiceUnavailableError } from "../../../src/errors";

const SAMPLES = join(__dirname, "..", "..", "..", "..", "docs", "samples");

/** A stub resolver that returns a canned DKIM result for the given domains. */
function verifierWith(results: { domain: string; status: string }[]) {
  return new DkimVerifier(async () => ({ results: results.map((r) => ({ status: { result: r.status }, signingDomain: r.domain })) }));
}

describe("DkimVerifier.verify (FR-022)", () => {
  const mime = new Uint8Array(readFileSync(join(SAMPLES, "bac-card-alert.eml")));

  it("passes a valid signature from the template's domain", async () => {
    const v = verifierWith([{ domain: "baccredomatic.cr", status: "pass" }]);
    expect(await v.verify(mime, "baccredomatic.cr")).toBe(true);
  });

  it("passes a subdomain of the template's domain", async () => {
    const v = verifierWith([{ domain: "mail.baccredomatic.cr", status: "pass" }]);
    expect(await v.verify(mime, "baccredomatic.cr")).toBe(true);
  });

  it("does not accept an amazonses.com signature alone", async () => {
    const v = verifierWith([{ domain: "amazonses.com", status: "pass" }]);
    expect(await v.verify(mime, "baccredomatic.cr")).toBe(false);
  });

  it("does not accept a failing signature from the right domain", async () => {
    const v = verifierWith([{ domain: "baccredomatic.cr", status: "fail" }]);
    expect(await v.verify(mime, "baccredomatic.cr")).toBe(false);
  });
});

describe("DkimVerifier.verify — temporary failures (T156, FR-021, FR-022)", () => {
  const mime = new Uint8Array(readFileSync(join(SAMPLES, "bac-card-alert.eml")));

  it("answers a DKIM temperror from the bank's domain with a retryable error instead of rejecting", async () => {
    const v = verifierWith([{ domain: "baccredomatic.cr", status: "temperror" }]);
    await expect(v.verify(mime, "baccredomatic.cr")).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it("answers a DNS failure (the lookup throws) with a retryable error", async () => {
    const v = new DkimVerifier(async () => { throw Object.assign(new Error("queryTxt ETIMEOUT baccredomatic.cr"), { code: "ETIMEOUT" }); });
    await expect(v.verify(mime, "baccredomatic.cr")).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it("still rejects a definite failure, and ignores a temperror from another domain", async () => {
    expect(await verifierWith([{ domain: "baccredomatic.cr", status: "permerror" }]).verify(mime, "baccredomatic.cr")).toBe(false);
    expect(await verifierWith([{ domain: "baccredomatic.cr", status: "fail" }, { domain: "amazonses.com", status: "temperror" }]).verify(mime, "baccredomatic.cr")).toBe(false);
  });

  it("maps to a 503 the script retries", () => {
    expect(new ServiceUnavailableError().status).toBe(503);
  });
});
