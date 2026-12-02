/** In-memory object store keyed by object key. */
export class FakeRawStore {
  readonly objects = new Map<string, Uint8Array>();

  put(key: string, bytes: Uint8Array) {
    this.objects.set(key, bytes);
  }

  async putRawEmail(userId: string, messageId: string, mime: string | Uint8Array): Promise<string> {
    const key = `raw/${userId}/${messageId}.eml`;
    this.objects.set(key, typeof mime === "string" ? new Uint8Array(Buffer.from(mime)) : mime);
    return key;
  }

  async getObject(key: string): Promise<Uint8Array> {
    const b = this.objects.get(key);
    if (!b) throw new Error(`no object ${key}`);
    return b;
  }
}
