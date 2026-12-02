import { BANK_NAMES, type Account } from "@shared/types";

/** Groups an IBAN into fours for display: "CR00 0102 0000 0123 4567 81". */
export function groupIban(iban: string): string {
  return iban.replace(/(.{4})/g, "$1 ").trim();
}

/** A card as the design writes it: "•••• 1111". */
export function maskedCard(last4: string): string {
  return `•••• ${last4}`;
}

/**
 * One row of the Accounts table as the server renders it (class diagram 2d "Accounts"): the
 * bank's name, the IBAN grouped in fours, and each card masked. An empty IBAN or card list is
 * left undefined, and the page shows "—" for it.
 */
export function accountRow(a: Account): { name: string; bank: string; currency: string; iban?: string; cards?: string } {
  return {
    name: a.name,
    bank: BANK_NAMES[a.bank],
    currency: a.currency,
    iban: a.iban ? groupIban(a.iban) : undefined,
    cards: a.cardLast4s.length ? a.cardLast4s.map(maskedCard).join("  ") : undefined,
  };
}
