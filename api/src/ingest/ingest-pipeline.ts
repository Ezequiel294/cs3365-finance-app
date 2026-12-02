import type { Account, ImportJob } from "@shared/types";
import type { Clock } from "../clock";
import type { TransactItem } from "../repositories/dynamo-store";
import { AlreadyClaimedError } from "../services/transaction-service";
import type { TransactionService } from "../services/transaction-service";
import { CsvReader } from "./csv-reader";
import { CsvTemplateParser, RowError } from "./csv-template-parser";
import { KindResolver } from "./kind-resolver";
import { ParsedRowSchema } from "./parsed-row-schema";
import { TemplateRegistry } from "./template-registry";
import type { CsvTemplate, ParsedTransaction, StatementData } from "./types";
import { createHash } from "node:crypto";
import { flow } from "@shared/money";

export interface IngestionWriter {
  getImport(userId: string, id: string): Promise<ImportJob | undefined>;
  updateImport(userId: string, job: ImportJob): Promise<void>;
  setFileStatus(userId: string, sha256: string, status: string): Promise<void>;
  rowClaimItem(userId: string, fingerprint: string): TransactItem;
}

export interface AccountReader {
  getAccount(userId: string, id: string): Promise<Account | undefined>;
  listAccounts(userId: string): Promise<Account[]>;
  accountCountItem(userId: string, accountId: string, delta: number): TransactItem;
}

export interface RawReader {
  getObject(key: string): Promise<Uint8Array>;
}

export interface WriteStore {
  transactWrite(items: TransactItem[]): Promise<void>;
}

export interface IngestPipelineDeps {
  ingestion: IngestionWriter;
  reference: AccountReader;
  raw: RawReader;
  transactions: TransactionService;
  clock: Clock;
}

const MESSAGES = {
  noTemplate: "This file is not a BAC or Banco Nacional statement export.",
  bank: (b: string, account: string, bankName: string) => `This is a ${b} statement, but the account ${account} is at ${bankName}.`,
  currency: (fileCur: string, account: string, accountCur: string) => `This statement is in ${fileCur}, but the account ${account} is in ${accountCur}.`,
  columns: (b: string) => `The statement's columns are not the expected ones for ${b}.`,
};
const BANK_NAME: Record<string, string> = { BAC: "BAC", BN: "Banco Nacional" };

/** Reads CSV statements (and, from US6, alert emails) into transactions (class diagram 5a). */
export class IngestPipeline {
  constructor(private readonly deps: IngestPipelineDeps) {}

  async processCsv(userId: string, importId: string): Promise<ImportJob> {
    const d = this.deps;
    const job = (await d.ingestion.getImport(userId, importId))!;
    const account = await d.reference.getAccount(userId, job.accountId);
    if (!account) return this.fail(userId, job, "That account no longer exists.");

    const bytes = await d.raw.getObject(`imports/${userId}/${importId}.csv`);
    const lines = CsvReader.decode(bytes);
    const template = TemplateRegistry.detect(lines);
    if (!template) return this.fail(userId, job, MESSAGES.noTemplate);
    if (template.bank !== account.bank) return this.fail(userId, job, MESSAGES.bank(template.bank, account.name, BANK_NAME[account.bank]));

    const data = CsvTemplateParser.extract(lines, template);
    if (template.currencySource === "preamble" && data.meta.currency && data.meta.currency !== account.currency) {
      return this.fail(userId, job, MESSAGES.currency(data.meta.currency, account.name, account.currency));
    }
    if (data.rows.length === 0 && !data.checksum) return this.fail(userId, job, MESSAGES.columns(template.bank));

    const accounts = await d.reference.listAccounts(userId);
    const ownIbans = accounts.map((a) => a.iban).filter(Boolean) as string[];

    const parsed: ParsedTransaction[] = [];
    const rowErrors: { line: number; reason: string }[] = [];
    for (const row of data.rows) {
      try {
        const p = CsvTemplateParser.parseRow(row, template, data.meta, account);
        ParsedRowSchema.parse(p);
        p.kind = KindResolver.resolve(p, template.kindRules, ownIbans, data.meta.holderName ?? "");
        parsed.push(p);
      } catch (e) {
        rowErrors.push({ line: (e as RowError).line ?? row.line ?? 0, reason: (e as Error).message });
      }
    }

    let imported = 0;
    let transfers = 0;
    let skipped = 0;
    let actualOut = 0;
    let actualIn = 0;
    for (const p of parsed) {
      const fingerprint = fingerprintOf(p);
      try {
        await d.transactions.save(userId, p, [d.ingestion.rowClaimItem(userId, fingerprint)]);
        imported += 1;
        if (p.kind === "transfer") transfers += 1;
        if (p.direction === "out") actualOut += p.amountMinor;
        else actualIn += p.amountMinor;
      } catch (e) {
        if (e instanceof AlreadyClaimedError) skipped += 1;
        else throw e;
      }
      void flow;
    }

    if (imported > 0) {
      await d.transactions.bumpAccount(userId, account.id, imported);
    }

    const checksum = data.checksum
      ? { ...data.checksum, actualOutMinor: actualOut, actualInMinor: actualIn, ok: data.checksum.expectedOutMinor === actualOut && data.checksum.expectedInMinor === actualIn }
      : undefined;

    const done: ImportJob = { ...job, status: "DONE", imported, transfers, merged: 0, skipped, rowErrors, ...(checksum ? { checksum } : {}), ...(data.meta.iban ? { statementIban: data.meta.iban } : {}), ...(data.meta.statementDate ? { statementDate: data.meta.statementDate } : {}) } as ImportJob;
    await d.ingestion.updateImport(userId, done);
    await d.ingestion.setFileStatus(userId, job.fileHash, "DONE");
    return done;
  }

  private async fail(userId: string, job: ImportJob, reason: string): Promise<ImportJob> {
    const failed: ImportJob = { ...job, status: "FAILED", failureReason: reason } as ImportJob;
    await this.deps.ingestion.updateImport(userId, failed);
    await this.deps.ingestion.setFileStatus(userId, job.fileHash, "FAILED");
    return failed;
  }
}

/** SHA-256 of the stable fields, so an overlapping statement skips rows already imported. */
export function fingerprintOf(p: ParsedTransaction): string {
  const key = [p.accountId, "csv", p.localDate, p.statementRef ?? "", p.amountMinor, p.direction].join("|");
  return createHash("sha256").update(key).digest("hex");
}
