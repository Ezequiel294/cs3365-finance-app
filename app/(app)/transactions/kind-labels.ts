import type { TransactionKind } from "@shared/types";

/** Type wording from class diagram 2d "Transactions". */
export const KIND_LABEL: Record<TransactionKind, string> = {
  purchase: "Purchase",
  sinpe_sent: "SINPE sent",
  payment_sent: "Bank transfer sent",
  refund: "Refund",
  income: "Income",
  sinpe_received: "SINPE received",
  transfer: "Between my own accounts",
  card_payment: "Credit card payment",
};
