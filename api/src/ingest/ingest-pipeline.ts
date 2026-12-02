import { isKindAllowed } from "@shared/kinds";
import type { Account, ImportJob, Rule, Transaction } from "@shared/types";
import { Categorizer } from "../categorize/categorizer";
import { Normalizer } from "../categorize/normalizer";
import { RuleSet } from "../categorize/rule-set";
import type { Clock } from "../clock";
import { RollupPlanner } from "../rollups/rollup-planner";
import type { TransactItem } from "../repositories/dynamo-store";
import { AlreadyClaimedError } from "../services/transaction-service";
import { INTERRUPTED_REASON } from "../services/import-service";
import { logger } from "../logger";
import type { TransactionService } from "../services/transaction-service";
import { CsvReader } from "./csv-reader";
import { CsvTemplateParser, RowError } from "./csv-template-parser";
import { DuplicateMatcher, shiftDate, WINDOW_DAYS } from "./duplicate-matcher";
import { KindResolver } from "./kind-resolver";
import { ParsedRowSchema, rowSchemaReason } from "./parsed-row-schema";
import { ZodError } from "zod";
import { TemplateRegistry } from "./template-registry";
import type { ParsedTransaction } from "./types";
import { createHash } from "node:crypto";
import { EmailParseError, EmailTemplateParser } from "./email-template-parser";
import { DkimVerifier } from "./dkim-verifier";
import { simpleParser } from "mailparser";

export interface IngestionWriter {
  getImport(userId: string, id: string): Promise<ImportJob | undefined>;
  updateImport(userId: string, job: ImportJob): Promise<void>;
  setFileStatus(userId: string, sha256: string, status: string, at?: string): Promise<void>;
  rowClaimItem(userId: string, fingerprint: string): TransactItem;
  claimMessage?(userId: string, messageId: string, now?: Date): Promise<boolean>;
  releaseMessage?(userId: string, messageId: string): Promise<void>;
  getMessage?(userId: string, messageId: string): Promise<unknown>;
  updateMessage?(userId: string, message: Record<string, unknown>): Promise<void>;
  putUnparsed?(userId: string, entry: Record<string, unknown>): Promise<void>;
}

export interface AccountReader {
  getAccount(userId: string, id: string): Promise<Account | undefined>;
  listAccounts(userId: string): Promise<Account[]>;
  findAccountByCard?(userId: string, last4: string): Promise<Account | undefined>;
  accountCountItem(userId: string, accountId: string, delta: number): TransactItem;
  /** The user's rules (research R3): all of them once per import, or one for an alert. */
  listRules?(userId: string): Promise<Rule[]>;
  getRule?(userId: string, merchantKey: string): Promise<Rule | undefined>;
}

/**
 * Normalizer → Categorizer for a statement row or alert (research R3, FR-020): the user's rule
 * gives its category, tags, and kind; without one the row stays uncategorized (FR-021).
 */
function categorize(p: ParsedTransaction, ruleSet: RuleSet): void {
  const key = Normalizer.normalize(p.merchantRaw);
  if (key) p.merchantKey = key;
  const result = Categorizer.categorize(ruleSet, key);
  if (result.categorizedBy !== "rule") return;
  if (result.categoryId) {
    p.categoryId = result.categoryId;
    p.categorizedBy = "rule";
    p.tagIds = result.tagIds;
  }
  if (result.kind && isKindAllowed(p.direction, result.kind)) p.kind = result.kind;
}

/** The rollup items a row's write touches: its own and, for a merge, the existing one's. */
function rollupKeys(p: ParsedTransaction, existing?: Transaction): string[] {
  const own = { ...p, id: "", tagIds: p.tagIds ?? [] } as unknown as Transaction;
  const deltas = [...RollupPlanner.plan(undefined, own), ...(existing ? RollupPlanner.plan(undefined, existing) : [])];
  return [...new Set(deltas.map((d) => `${d.month}#${d.dimension}#${d.dimensionId}#${d.currency}`))].sort();
}

/** DynamoDB's limit on the items of one TransactWriteItems; each row brings 2 (research R8). */
const MAX_WRITE_ITEMS = 100;

type WriteUnit = { rows: ParsedTransaction[]; keys: string[]; batch: boolean };

/**
 * Research R8: new rows (no exact match) that add to a rollup are grouped by the rollup items
 * they touch, at most (100 − items) / 2 rows per write; every other row is written alone.
 * Units keep the file order of their first row.
 */
function planWrites(parsed: ParsedTransaction[], matches: Map<ParsedTransaction, { type: string; existing?: Transaction }>): WriteUnit[] {
  const units: WriteUnit[] = [];
  const open = new Map<string, WriteUnit>();
  for (const p of parsed) {
    const match = matches.get(p);
    const keys = rollupKeys(p, match?.type === "exact" ? match.existing : undefined);
    if (match?.type === "exact" || keys.length === 0) {
      units.push({ rows: [p], keys, batch: false });
      continue;
    }
    const signature = keys.join("|");
    const unit = open.get(signature);
    if (unit && (unit.rows.length + 1) * 2 + keys.length <= MAX_WRITE_ITEMS) {
      unit.rows.push(p);
      continue;
    }
    const fresh = { rows: [p], keys, batch: true };
    open.set(signature, fresh);
    units.push(fresh);
  }
  return units;
}

export interface RawReader {
  getObject(key: string): Promise<Uint8Array>;
  putRawEmail?(userId: string, messageId: string, mime: string | Uint8Array): Promise<string>;
}

export interface WriteStore {
  transactWrite(items: TransactItem[]): Promise<void>;
}

export interface EmailVerifier {
  verify(mime: Uint8Array, dkimDomain: string): Promise<boolean>;
}

export interface EmailMeta {
  sender: string;
  subject: string;
  receivedAt: string;
}

export interface IngestResult {
  status: "imported" | "duplicate" | "rejected" | "unparsed";
  reason?: string;
  transactionId?: string;
}

export interface IngestPipelineDeps {
  ingestion: IngestionWriter;
  reference: AccountReader;
  raw: RawReader;
  transactions: TransactionService;
  clock: Clock;
  dkim?: EmailVerifier;
  senders?: () => string[];
}

const MESSAGES = {
  noTemplate: "This file is not a BAC or Banco Nacional statement export.",
  bank: (b: string, account: string, bankName: string) => `This is a ${b} statement, but the account ${account} is at ${bankName}.`,
  currency: (fileCur: string, account: string, accountCur: string) => `This statement is in ${fileCur}, but the account ${account} is in ${accountCur}.`,
  columns: (b: string) => `The statement's columns are not the expected ones for ${b}.`,
};
/** Row writes in flight during an import (research R10). */
const IMPORT_CONCURRENCY = 16;
const BANK_NAME: Record<string, string> = { BAC: "BAC", BN: "Banco Nacional" };

/** Reads CSV statements (and, from US6, alert emails) into transactions (class diagram 5a). */
export class IngestPipeline {
  constructor(private readonly deps: IngestPipelineDeps) {}

  /**
   * Imports one uploaded statement. The job and its file claim are PROCESSING while it runs;
   * an error ends them FAILED with a reason instead of leaving them stuck (FR-017).
   */
  async processCsv(userId: string, importId: string): Promise<ImportJob> {
    const d = this.deps;
    const stored = (await d.ingestion.getImport(userId, importId))!;
    const at = d.clock.now().toISOString();
    const job: ImportJob = { ...stored, status: "PROCESSING", updatedAt: at };
    await d.ingestion.updateImport(userId, job);
    await d.ingestion.setFileStatus(userId, job.fileHash, "PROCESSING", at);
    try {
      return await this.importRows(userId, importId, job);
    } catch (e) {
      logger.requestFailed(e, { method: "S3", route: "imports" });
      return this.fail(userId, job, INTERRUPTED_REASON);
    }
  }

  private async importRows(userId: string, importId: string, job: ImportJob): Promise<ImportJob> {
    const d = this.deps;
    const account = await d.reference.getAccount(userId, job.accountId);
    if (!account) return this.fail(userId, job, "That account no longer exists.");

    const bytes = await d.raw.getObject(`imports/${userId}/${importId}.csv`);
    const lines = CsvReader.decode(bytes);
    const template = TemplateRegistry.detect(lines);
    if (!template) return this.fail(userId, job, MESSAGES.noTemplate);
    if (template.bank !== account.bank) return this.fail(userId, job, MESSAGES.bank(BANK_NAME[template.bank], account.name, BANK_NAME[account.bank]));

    const data = CsvTemplateParser.extract(lines, template);
    if (template.currencySource === "preamble" && data.meta.currency && data.meta.currency !== account.currency) {
      return this.fail(userId, job, MESSAGES.currency(data.meta.currency, account.name, account.currency));
    }
    if (data.columnsOk === false || (data.rows.length === 0 && !data.checksum)) return this.fail(userId, job, MESSAGES.columns(BANK_NAME[template.bank]));

    const accounts = await d.reference.listAccounts(userId);
    const ownIbans = accounts.map((a) => a.iban).filter(Boolean) as string[];

    // The user's rules, read once for the whole file (research R3).
    const ruleSet = RuleSet.from((await d.reference.listRules?.(userId)) ?? []);
    const parsed: ParsedTransaction[] = [];
    const rowErrors: { line: number; reason: string }[] = [];
    for (const row of data.rows) {
      try {
        const p = CsvTemplateParser.parseRow(row, template, data.meta, account);
        ParsedRowSchema.parse(p);
        p.kind = KindResolver.resolve(p, template.kindRules, ownIbans, data.meta.holderName ?? "");
        // Before the duplicate check, so a merge can compare both sides' filing (research R3, R7).
        categorize(p, ruleSet);
        parsed.push(p);
      } catch (e) {
        const reason = e instanceof ZodError ? rowSchemaReason(e) : (e as Error).message;
        rowErrors.push({ line: (e as RowError).line ?? row.line ?? 0, reason });
      }
    }

    // Research R10: load the account's transactions around the statement once, match every row
    // in memory (each existing transaction to at most one row, R3), then write with a
    // concurrency of 16, no two of them touching the same rollup item (002 research R8); the
    // counter is updated once.
    const matches = new Map<ParsedTransaction, Awaited<ReturnType<DuplicateMatcher["findMatch"]>>>();
    if (parsed.length) {
      const dates = parsed.map((p) => p.localDate).sort();
      const nearby = await d.transactions.nearby(userId, account.id, shiftDate(dates[0], -WINDOW_DAYS), shiftDate(dates[dates.length - 1], WINDOW_DAYS));
      const classifier = new DuplicateMatcher({ findNear: async () => nearby });
      const used = new Set<string>();
      for (const p of parsed) {
        const match = classifier.classify(p, nearby.filter((t) => !used.has(t.id)));
        if (match.existing) used.add(match.existing.id);
        matches.set(p, match);
      }
    }

    let imported = 0;
    let transfers = 0;
    let skipped = 0;
    let merged = 0;
    let actualOut = 0;
    let actualIn = 0;
    let outCount = 0;
    let inCount = 0;
    // The first error stops every writer; the rows saved before it are still counted (T166).
    let failure: { error: unknown } | undefined;
    // Every row of the file counts towards the totals check, including rows already
    // imported, which the bank's printed totals include too (FR-018, US4/AC11).
    const countTotals = (p: ParsedTransaction) => {
      if (p.direction === "out") {
        actualOut += p.amountMinor;
        outCount += 1;
      } else {
        actualIn += p.amountMinor;
        inCount += 1;
      }
    };
    const writeRow = async (p: ParsedTransaction) => {
      try {
        const result = await d.transactions.saveMatched(userId, p, matches.get(p) ?? { type: "none" }, [d.ingestion.rowClaimItem(userId, fingerprintOf(p))]);
        imported += 1;
        if (result.status === "merged") merged += 1;
        if (p.kind === "transfer") transfers += 1;
      } catch (e) {
        if (!(e instanceof AlreadyClaimedError)) {
          failure ??= { error: e };
          return;
        }
        skipped += 1;
      }
      countTotals(p);
    };
    // Research R8: new rows that add to a rollup are written several per write; a batch
    // refused by a row claim is written again row by row.
    const writeBatch = async (rows: ParsedTransaction[]) => {
      try {
        await d.transactions.saveBatch(userId, rows.map((p) => ({ parsed: p, near: matches.get(p)?.type === "near" ? matches.get(p)!.existing : undefined, extraItems: [d.ingestion.rowClaimItem(userId, fingerprintOf(p))] })));
      } catch (e) {
        if (!(e instanceof AlreadyClaimedError)) {
          failure ??= { error: e };
          return;
        }
        for (const p of rows) if (!failure) await writeRow(p);
        return;
      }
      for (const p of rows) {
        imported += 1;
        if (p.kind === "transfer") transfers += 1;
        countTotals(p);
      }
    };
    const units = planWrites(parsed, matches);
    // No two writes in flight touch the same rollup item (research R8).
    const busy = new Set<string>();
    let released: () => void = () => {};
    let wake = new Promise<void>((r) => (released = r));
    const writer = async () => {
      while (!failure && units.length) {
        const i = units.findIndex((u) => !u.keys.some((k) => busy.has(k)));
        if (i < 0) {
          await wake;
          continue;
        }
        const [unit] = units.splice(i, 1);
        for (const k of unit.keys) busy.add(k);
        try {
          if (unit.batch) await writeBatch(unit.rows);
          else await writeRow(unit.rows[0]);
        } finally {
          for (const k of unit.keys) busy.delete(k);
          const notify = released;
          wake = new Promise<void>((r) => (released = r));
          notify();
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, units.length) }, writer));

    // The account counter grows by the rows saved as new (a merged row joined an existing one).
    if (imported - merged > 0) {
      await d.transactions.bumpAccount(userId, account.id, imported - merged);
    }
    if (failure) throw failure.error;

    // BAC's Total line also has the number of debits and credits; both must match (FR-012).
    const counted = data.checksum?.expectedOutCount !== undefined;
    const countsOk = !counted || (data.checksum!.expectedOutCount === outCount && data.checksum!.expectedInCount === inCount);
    const checksum = data.checksum
      ? {
          ...data.checksum,
          actualOutMinor: actualOut,
          actualInMinor: actualIn,
          ...(counted ? { actualOutCount: outCount, actualInCount: inCount } : {}),
          ok: data.checksum.expectedOutMinor === actualOut && data.checksum.expectedInMinor === actualIn && countsOk,
        }
      : undefined;

    const done: ImportJob = { ...job, status: "DONE", updatedAt: d.clock.now().toISOString(), imported, transfers, merged, skipped, rowErrors, ...(checksum ? { checksum } : {}), ...(data.meta.iban ? { statementIban: data.meta.iban } : {}), ...(data.meta.statementDate ? { statementDate: data.meta.statementDate } : {}) } as ImportJob;
    await d.ingestion.updateImport(userId, done);
    await d.ingestion.setFileStatus(userId, job.fileHash, "DONE", done.updatedAt);
    return done;
  }

  /** Parses a raw MIME alert, stores it, and processes it (POST /ingest/gmail). */
  async ingestRawEmail(userId: string, mime: string): Promise<IngestResult> {
    const mail = await simpleParser(Buffer.from(mime));
    const messageId = (mail.messageId ?? "").replace(/^<|>$/g, "") || createHash("sha256").update(mime).digest("hex");
    const sender = mail.from?.value?.[0]?.address ?? "";
    const subject = mail.subject ?? "";
    const receivedAt = (mail.date ?? this.deps.clock.now()).toISOString();
    const rawRef = (await this.deps.raw.putRawEmail?.(userId, messageId, mime)) ?? `raw/${userId}/${messageId}.eml`;
    return this.processEmail(userId, messageId, rawRef, { sender, subject, receivedAt });
  }

  /** Reads one alert email into a transaction (01-S08, contracts/gmail-ingest.md order). */
  /**
   * Re-runs a stored email for a retry, skipping the claim (01-S08c). The stored `receivedAt`
   * keeps the `UNPARSED#` key the same, so a still-unparsed outcome rewrites that entry (T179).
   */
  async reprocessFromStore(userId: string, messageId: string, receivedAt?: string): Promise<IngestResult> {
    const rawRef = `raw/${userId}/${messageId}.eml`;
    const mime = await this.deps.raw.getObject(rawRef);
    const mail = await simpleParser(Buffer.from(mime));
    const meta: EmailMeta = {
      sender: mail.from?.value?.[0]?.address ?? "",
      subject: mail.subject ?? "",
      receivedAt: receivedAt ?? (mail.date ?? this.deps.clock.now()).toISOString(),
    };
    return this.processEmail(userId, messageId, rawRef, meta, { skipClaim: true });
  }

  async processEmail(userId: string, messageId: string, rawRef: string, meta: EmailMeta, options: { skipClaim?: boolean } = {}): Promise<IngestResult> {
    const d = this.deps;
    if (!options.skipClaim) {
      const claimed = (await d.ingestion.claimMessage?.(userId, messageId, d.clock.now())) ?? true;
      if (!claimed) return { status: "duplicate" };
    }
    try {
      return await this.readEmail(userId, messageId, rawRef, meta);
    } catch (e) {
      // Release the claim, so the script's resend after this 5xx is processed (FR-021, FR-026).
      // A retry (skipClaim) owns its record and puts it back to unparsed itself (T179).
      if (!options.skipClaim) await d.ingestion.releaseMessage?.(userId, messageId).catch(() => undefined);
      throw e;
    }
  }

  private async readEmail(userId: string, messageId: string, rawRef: string, meta: EmailMeta): Promise<IngestResult> {
    const d = this.deps;

    const finish = async (status: IngestResult["status"], reason?: string, transactionId?: string): Promise<IngestResult> => {
      await d.ingestion.updateMessage?.(userId, { messageId, status, reason, transactionId, receivedAt: meta.receivedAt });
      if (status === "unparsed") {
        await d.ingestion.putUnparsed?.(userId, { messageId, reason, receivedAt: meta.receivedAt, ttl: Math.floor(new Date(meta.receivedAt).getTime() / 1000) + 30 * 24 * 60 * 60 });
      }
      return { status, reason, transactionId };
    };

    if (!TemplateRegistry.isAllowedSender(meta.sender)) return finish("rejected");
    const template = TemplateRegistry.match(meta.sender, meta.subject);
    if (!template) return finish("unparsed", "NO_TEMPLATE");

    const mime = await d.raw.getObject(rawRef);
    const dkim = this.deps.dkim ?? new DkimVerifier();
    if (!(await dkim.verify(mime, template.dkimDomain))) return finish("rejected");

    let parsed: ParsedTransaction;
    try {
      parsed = await EmailTemplateParser.parse(mime, template);
    } catch (e) {
      if (e instanceof EmailParseError) return finish("unparsed", e.reason);
      throw e;
    }

    const account = await d.reference.findAccountByCard?.(userId, parsed.cardLast4 ?? "");
    if (!account) return finish("unparsed", `UNKNOWN_CARD:${parsed.cardLast4 ?? ""}`);

    parsed.accountId = account.id;
    parsed.sourceRef = messageId;
    // One GetItem for this alert's merchant, under the connection's user only (FR-025).
    const key = Normalizer.normalize(parsed.merchantRaw);
    const rule = key ? await d.reference.getRule?.(userId, key) : undefined;
    categorize(parsed, RuleSet.from(rule ? [rule] : []));
    const result = await d.transactions.saveParsed(userId, parsed, []);
    if (result.status === "saved") await d.transactions.bumpAccount(userId, account.id, 1);
    // The id of the transaction saved, or of the one it merged into (contracts/gmail-ingest.md).
    return finish("imported", undefined, result.transactionId);
  }

  private async fail(userId: string, job: ImportJob, reason: string): Promise<ImportJob> {
    const at = this.deps.clock.now().toISOString();
    const failed: ImportJob = { ...job, status: "FAILED", failureReason: reason, updatedAt: at } as ImportJob;
    await this.deps.ingestion.updateImport(userId, failed);
    await this.deps.ingestion.setFileStatus(userId, job.fileHash, "FAILED", at);
    return failed;
  }
}

/** SHA-256 of the stable fields, so an overlapping statement skips rows already imported. */
export function fingerprintOf(p: ParsedTransaction): string {
  const key = [p.accountId, "csv", p.localDate, p.statementRef ?? "", p.amountMinor, p.direction].join("|");
  return createHash("sha256").update(key).digest("hex");
}
