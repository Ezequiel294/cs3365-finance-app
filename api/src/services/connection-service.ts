import { randomBytes, createHash } from "node:crypto";
import type { HeldEmails, PurgeResult } from "@shared/types";
import type { Clock } from "../clock";
import { ConflictError, NotFoundError, UnauthorizedError } from "../errors";
import { logger as defaultLogger, type AppLogger } from "../logger";

export interface Connection {
  id: string;
  type: "gmail";
  status: "pending" | "active" | "revoked";
  tokenPrefix: string;
  /** SHA-256 of the current key (a hash, never the key), so it can be revoked by connection. */
  tokenHash?: string;
  userId?: string;
  lastSeenAt?: string;
  createdAt: string;
  revokedAt?: string;
}

export interface ConnectionStore {
  listConnections(userId: string): Promise<Connection[]>;
  getToken(hash: string): Promise<{ userId: string; connectionId: string } | undefined>;
  writeConnection(connection: Connection, putToken?: { hash: string; userId: string; connectionId: string }, deleteTokenHash?: string): Promise<void>;
  /** Several connection writes in one TransactWriteItems (research R8). */
  writeConnections(userId: string, writes: ConnectionWrite[]): Promise<void>;
  touchConnection(userId: string, connectionId: string, at: string): Promise<void>;
  /** Deletes every UNPARSED# entry of the user; returns how many are left (006 research R2). */
  deleteUnparsedAll(userId: string): Promise<number>;
  /** How many UNPARSED# entries the user has (006 T032). */
  countUnparsed(userId: string): Promise<number>;
}

/** The user's held alert emails in the raw-ingest bucket (006 research R1, R2). */
export interface HeldEmailStore {
  listRawEmails(userId: string): Promise<{ key: string; lastModified: string }[]>;
  /** Returns the keys that could not be deleted. */
  deleteObjects(keys: string[]): Promise<string[]>;
}

export interface ConnectionWrite {
  connection: Connection;
  putToken?: { hash: string; userId: string; connectionId: string };
  deleteTokenHash?: string;
}

export interface GmailSetup {
  connectionId: string;
  token: string;
  script: string;
}

/** What `GET /api/connections` shows: never the key's hash or the owner (contracts/api.md, Constitution VII). */
export type PublicConnection = Pick<Connection, "id" | "status" | "tokenPrefix" | "lastSeenAt" | "createdAt" | "revokedAt">;

export interface ConnectionView {
  connection: PublicConnection;
  stale: boolean;
}

function publicView(c: Connection): PublicConnection {
  const view: PublicConnection = { id: c.id, status: c.status, tokenPrefix: c.tokenPrefix, createdAt: c.createdAt };
  if (c.lastSeenAt) view.lastSeenAt = c.lastSeenAt;
  if (c.revokedAt) view.revokedAt = c.revokedAt;
  return view;
}

export interface ConnectionServiceDeps {
  ingestion: ConnectionStore;
  /** The raw-ingest bucket (006). */
  raw: HeldEmailStore;
  logger?: AppLogger;
  senders: () => string[];
  clock: Clock;
  script?: (apiBase: string) => string;
  apiBase?: string;
  newId?: () => string;
  newToken?: () => string;
}

const STALE_MS = 24 * 60 * 60 * 1000;
/** Held emails are those stored in the last 30 days; lifecycle expiry may lag (006 research R1). */
const HELD_MS = 30 * 24 * 60 * 60 * 1000;

/** Gmail connection lifecycle (01-S08, 01-S09, research R8). */
export class ConnectionService {
  constructor(private readonly deps: ConnectionServiceDeps) {}

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private script(token: string): string {
    const base = this.deps.apiBase ?? "";
    return (this.deps.script ?? gmailScriptTemplate)(base);
  }

  /** Creates a connection, revoking any that is not already revoked first (Clarification 4). */
  async createGmail(userId: string): Promise<GmailSetup> {
    const existing = (await this.deps.ingestion.listConnections(userId)).filter((c) => c.status !== "revoked");
    const revokedAt = this.deps.clock.now().toISOString();
    const writes: ConnectionWrite[] = existing.map((c) => ({ connection: { ...c, status: "revoked", revokedAt }, deleteTokenHash: c.tokenHash }));
    const token = (this.deps.newToken ?? defaultToken)();
    const id = (this.deps.newId ?? (() => randomBytes(8).toString("hex")))();
    const connection: Connection = {
      id,
      type: "gmail",
      status: "pending",
      tokenPrefix: token.slice(0, 6),
      tokenHash: this.hash(token),
      createdAt: this.deps.clock.now().toISOString(),
    };
    writes.push({ connection, putToken: { hash: this.hash(token), userId, connectionId: id } });
    // The old connections are revoked and the new one created in one write (research R8, FR-019a).
    await this.deps.ingestion.writeConnections(userId, writes);
    return { connectionId: id, token, script: this.script(token) };
  }

  async authenticate(token: string): Promise<{ userId: string; connectionId: string }> {
    const found = await this.deps.ingestion.getToken(this.hash(token));
    if (!found) throw new UnauthorizedError("The key was not accepted.");
    await this.deps.ingestion.touchConnection(found.userId, found.connectionId, this.deps.clock.now().toISOString());
    return found;
  }

  async heartbeat(token: string): Promise<void> {
    await this.authenticate(token);
  }

  async list(userId: string): Promise<ConnectionView[]> {
    const now = this.deps.clock.now().getTime();
    return (await this.deps.ingestion.listConnections(userId))
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      .map((connection) => ({
        connection: publicView(connection),
        stale: connection.status === "active" && Boolean(connection.lastSeenAt) && now - new Date(connection.lastSeenAt!).getTime() > STALE_MS,
      }));
  }

  async rotate(userId: string, connectionId: string): Promise<GmailSetup> {
    const connection = (await this.deps.ingestion.listConnections(userId)).find((c) => c.id === connectionId);
    if (!connection) throw new NotFoundError("That connection no longer exists.");
    if (connection.status === "revoked") throw new ConflictError("That connection is disconnected.");
    const token = (this.deps.newToken ?? defaultToken)();
    await this.deps.ingestion.writeConnection(
      { ...connection, status: "pending", tokenPrefix: token.slice(0, 6), tokenHash: this.hash(token) },
      { hash: this.hash(token), userId, connectionId },
      connection.tokenHash,
    );
    return { connectionId, token, script: this.script(token) };
  }

  /**
   * Disconnect (006 research R2, R4): first the key is deleted and the connection marked
   * revoked in one write, which fails the call if it fails; then every held email is deleted.
   * A failure of the second step never fails the call: the result says what is left.
   */
  async revoke(userId: string, connectionId: string): Promise<PurgeResult> {
    const connection = (await this.deps.ingestion.listConnections(userId)).find((c) => c.id === connectionId);
    if (!connection) throw new NotFoundError("That connection no longer exists.");
    if (connection.status === "revoked") throw new ConflictError("That connection is already disconnected.");
    await this.deps.ingestion.writeConnection({ ...connection, status: "revoked", revokedAt: this.deps.clock.now().toISOString() }, undefined, connection.tokenHash);
    this.log().info("connection revoked", { connectionId });
    return this.purgeHeldEmails(userId, connectionId);
  }

  /**
   * The alert emails held now: the last 30 days of raw/<userId>/ (006 research R1), and the
   * UNPARSED# entries, which can outlive their deleted emails (T032). Either failing throws.
   */
  async heldEmails(userId: string): Promise<HeldEmails> {
    const cutoff = this.deps.clock.now().getTime() - HELD_MS;
    const [objects, entries] = await Promise.all([this.deps.raw.listRawEmails(userId), this.deps.ingestion.countUnparsed(userId)]);
    const recent = objects.map((o) => o.lastModified).filter((at) => new Date(at).getTime() >= cutoff).sort();
    return recent.length ? { count: recent.length, oldestReceivedAt: recent[0], entries } : { count: 0, entries };
  }

  /**
   * Deletes every held email of the user, whatever its age, then the UNPARSED# entries
   * ("Delete them now", and step 2 of revoke). `deleted` counts only the last 30 days, the
   * ones `heldEmails` counts; `left` is null when the objects or entries could not be listed.
   */
  async purgeHeldEmails(userId: string, connectionId?: string): Promise<PurgeResult> {
    const cutoff = this.deps.clock.now().getTime() - HELD_MS;
    let deleted = 0;
    let left: number | null = 0;
    try {
      const objects = await this.deps.raw.listRawEmails(userId);
      const failed = new Set(objects.length ? await this.deps.raw.deleteObjects(objects.map((o) => o.key)) : []);
      deleted = objects.filter((o) => !failed.has(o.key) && new Date(o.lastModified).getTime() >= cutoff).length;
      left = failed.size;
    } catch {
      left = null;
    }
    try {
      const entriesLeft = await this.deps.ingestion.deleteUnparsedAll(userId);
      if (left !== null) left += entriesLeft;
    } catch {
      left = null;
    }
    this.log().info("held emails deleted", { ...(connectionId ? { connectionId } : {}), deleted, left });
    return { deleted, left };
  }

  private log(): AppLogger {
    return this.deps.logger ?? defaultLogger;
  }
}

function defaultToken(): string {
  return randomBytes(24).toString("base64url");
}

function gmailScriptTemplate(apiBase: string): string {
  return `// Paste into script.google.com. Store the key in Script Properties as INGEST_TOKEN.\nvar API_BASE = ${JSON.stringify(apiBase)};\n// ...the script source is served by the API...`;
}
