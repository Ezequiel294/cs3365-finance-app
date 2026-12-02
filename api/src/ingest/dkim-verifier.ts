import { ServiceUnavailableError } from "../errors";

/** A DKIM result, the shape `mailauth`'s `authenticate` returns for our needs. */
export interface DkimResult {
  results: { status: { result: string }; signingDomain?: string }[];
}

export type DkimAuthenticate = (mime: Uint8Array) => Promise<DkimResult>;

/** Verifies a DKIM signature from the bank's domain (FR-022, research R9). */
export class DkimVerifier {
  private readonly authenticate: DkimAuthenticate;

  constructor(authenticate?: DkimAuthenticate) {
    this.authenticate = authenticate ?? defaultAuthenticate;
  }

  /**
   * True for a passing signature from the bank's domain, false for a definite failure. A DNS
   * failure, or a `temperror` on the bank's signature, cannot decide either way: it throws a
   * retryable 503, so the script sends the alert again instead of it being rejected (FR-021).
   */
  async verify(mime: Uint8Array, dkimDomain: string): Promise<boolean> {
    let results: DkimResult["results"];
    try {
      ({ results } = await this.authenticate(mime));
    } catch {
      throw new ServiceUnavailableError("The bank's signature could not be checked right now.");
    }
    const fromBank = (r: DkimResult["results"][number]) => {
      const d = (r.signingDomain ?? "").toLowerCase();
      return d === dkimDomain || d.endsWith(`.${dkimDomain}`);
    };
    if (results.some((r) => r.status?.result === "pass" && fromBank(r))) return true;
    if (results.some((r) => r.status?.result === "temperror" && (fromBank(r) || !r.signingDomain))) {
      throw new ServiceUnavailableError("The bank's signature could not be checked right now.");
    }
    return false;
  }
}

async function defaultAuthenticate(mime: Uint8Array): Promise<DkimResult> {
  const { dkimVerify } = await import("mailauth/lib/dkim/verify.js").catch(async () => {
    const mod = await import("mailauth");
    return { dkimVerify: (mod as { dkimVerify?: unknown }).dkimVerify } as { dkimVerify: (b: Buffer) => Promise<DkimResult> };
  });
  return (dkimVerify as (b: Buffer) => Promise<DkimResult>)(Buffer.from(mime));
}
