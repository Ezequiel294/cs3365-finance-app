import type { Bank, TransactionKind } from "@shared/types";

export interface EmailTemplate {
  id: string;
  bank: Bank;
  senders: string[];
  subject: RegExp;
  dkimDomain: string;
  fields: Record<string, RegExp>;
  clock: "24h" | "12h";
  typeMap: Record<string, TransactionKind>;
}

/** BAC "Notificación de transacción" (bank-formats.md §6a). */
export const bacNotificacion: EmailTemplate = {
  id: "bac-notificacion",
  bank: "BAC",
  senders: ["notificacionbac@baccredomatic.cr"],
  subject: /^Notificaci[oó]n de transacci[oó]n /,
  dkimDomain: "baccredomatic.cr",
  fields: {
    merchant: /Comercio:\s*(.+?)\s*Ciudad y país:/,
    dateTime: /Fecha:\s*(\w{3}) (\d{1,2}), (\d{4}), (\d{1,2}):(\d{2})/,
    cardLast4: /\b[A-Z]+:\s*\*{4,}(\d{4})/,
    authorization: /Autorización:\s*(\d+)/,
    reference: /Referencia:\s*(\d+)/,
    type: /Tipo de Transacción:\s*(.+?)\s+Monto:/,
    amount: /Monto:\s*(CRC|USD)\s*([\d.,]+)/,
  },
  clock: "24h",
  typeMap: { COMPRA: "purchase", DEVOLUCION: "refund" },
};

/** BN "Voucher Digital" (bank-formats.md §6b). */
export const bnVoucherDigital: EmailTemplate = {
  id: "bn-voucher-digital",
  bank: "BN",
  senders: ["bncontacto@bncr.fi.cr"],
  subject: /^Voucher Digital$/,
  dkimDomain: "bncr.fi.cr",
  fields: {
    typeAndMerchant: /comprobante de (\S+) realizada en (.+?) el \d{1,2} de/,
    dateTime: /(\w{3}) (\d{1,2}), (\d{4}) - (\d{1,2}):(\d{2}) ([ap])\.m\./,
    cardLast4: /\b(?:VISA|MASTER(?:CARD)?|AMEX)\s*\*{4,}(\d{4})/,
    authorization: /NRO\. AUT:\s*(\d+)/,
    reference: /REF:\s*(\d+)/,
    amount: /TOTAL:\s*(CRC|USD)\s*([\d.,]+)/,
  },
  clock: "12h",
  typeMap: { Compra: "purchase" },
};

export const EMAIL_TEMPLATES: EmailTemplate[] = [bacNotificacion, bnVoucherDigital];
