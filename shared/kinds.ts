import type { Direction, TransactionKind } from "./types";

/** The types a transaction can have for its direction, in the order the type select shows them (research R5). */
export const KINDS_BY_DIRECTION: Record<Direction, readonly TransactionKind[]> = {
  out: ["purchase", "sinpe_sent", "payment_sent", "transfer", "card_payment"],
  in: ["income", "sinpe_received", "refund", "transfer"],
};

export function isKindAllowed(direction: Direction, kind: TransactionKind): boolean {
  return KINDS_BY_DIRECTION[direction].includes(kind);
}
