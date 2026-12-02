import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DkimVerifier } from "../../../src/ingest/dkim-verifier";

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
