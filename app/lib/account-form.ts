import type { Account, Bank, Currency } from "@shared/types";

/** What the account form shows and submits (US1). */
export interface AccountFormValues {
  name: string;
  bank: Bank;
  currency: Currency;
  iban: string;
  cards: string;
}

/** The form's starting values: the account being edited, or the defaults for a new one. */
export function accountFormValues(account?: Account): AccountFormValues {
  return { name: account?.name ?? "", bank: account?.bank ?? "BAC", currency: account?.currency ?? "CRC", iban: account?.iban ?? "", cards: account?.cardLast4s.join(", ") ?? "" };
}

/**
 * A key per account, so the dialog is mounted again for each account it edits and its state
 * starts from that account instead of from the one it first showed (US1/AC3, US1/AC5).
 */
export function accountDialogKey(account?: Account): string {
  return account ? `account-${account.id}` : "account-new";
}

/** Whether the account's bank and currency can no longer change (FR-004). */
export function isLocked(account?: Account): boolean {
  return (account?.transactionCount ?? 0) > 0;
}

/** The typed values, kept so a refused save shows them again (US1/AC2, FR-010). */
export function readAccountForm(form: { get(name: string): unknown }, bank: Bank, currency: Currency): AccountFormValues {
  const text = (name: string) => String(form.get(name) ?? "");
  return { name: text("name"), bank, currency, iban: text("iban"), cards: text("cards") };
}

/** What is submitted: a locked account always sends its own bank and currency. */
export function accountPayload(values: AccountFormValues, account?: Account): AccountFormValues {
  if (account && isLocked(account)) return { ...values, bank: account.bank, currency: account.currency };
  return values;
}
