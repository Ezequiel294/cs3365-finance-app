/** Groups an IBAN into fours for display: "CR00 0102 0000 0123 4567 81". */
export function groupIban(iban: string): string {
  return iban.replace(/(.{4})/g, "$1 ").trim();
}

/** A card as the design writes it: "•••• 1111". */
export function maskedCard(last4: string): string {
  return `•••• ${last4}`;
}
