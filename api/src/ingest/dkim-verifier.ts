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

  async verify(mime: Uint8Array, dkimDomain: string): Promise<boolean> {
    const { results } = await this.authenticate(mime);
    return results.some((r) => {
      if (r.status?.result !== "pass") return false;
      const d = (r.signingDomain ?? "").toLowerCase();
      return d === dkimDomain || d.endsWith(`.${dkimDomain}`);
    });
  }
}

async function defaultAuthenticate(mime: Uint8Array): Promise<DkimResult> {
  const { dkimVerify } = await import("mailauth/lib/dkim/verify.js").catch(async () => {
    const mod = await import("mailauth");
    return { dkimVerify: (mod as { dkimVerify?: unknown }).dkimVerify } as { dkimVerify: (b: Buffer) => Promise<DkimResult> };
  });
  return (dkimVerify as (b: Buffer) => Promise<DkimResult>)(Buffer.from(mime));
}
