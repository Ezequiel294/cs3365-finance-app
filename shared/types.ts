/** Types shared by the Next.js app and the API (data-model.md). */
export type Bank = 'BAC' | 'BN';
export type Currency = 'CRC' | 'USD';

export const BANKS: readonly Bank[] = ['BAC', 'BN'];
export const CURRENCIES: readonly Currency[] = ['CRC', 'USD'];
export const BANK_NAMES: Record<Bank, string> = { BAC: 'BAC Credomatic', BN: 'Banco Nacional' };

export interface Account {
  id: string;
  name: string;
  bank: Bank;
  currency: Currency;
  iban?: string;
  cardLast4s: string[];
  /** Locks bank and currency while above 0 (research R6). */
  transactionCount: number;
  version: number;
}
