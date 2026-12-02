import type { TransactionList } from "@shared/types";
import type { TransactionStore } from "../repositories/transaction-repository";

/** Reads for the transaction list (class diagram 4). */
export class TransactionQueryService {
  constructor(private readonly txns: TransactionStore) {}

  async list(userId: string, from: string, to: string): Promise<TransactionList> {
    const transactions = await this.txns.listByDate(userId, from, to);
    const latest = await this.txns.latest(userId);
    return { transactions, latestMonthWithData: latest ? latest.localDate.slice(0, 7) : null };
  }
}
