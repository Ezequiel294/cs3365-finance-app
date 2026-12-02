import { z } from 'zod';

// data-model.md Account: name, bank, currency, iban, cardLast4s, version.

const MESSAGES = {
  name: 'Enter a name of up to 40 characters.',
  bank: 'Choose BAC Credomatic or Banco Nacional.',
  currency: 'Choose CRC or USD.',
  iban: 'An IBAN is CR followed by 20 digits.',
  card: 'Each card is the last 4 digits only, for example 1111.',
  cardRepeat: 'A card is listed twice.',
  version: 'Reload the page and try again.',
};

/** Spaces removed and upper-cased; an empty IBAN becomes `empty`. */
function normalizeIban<T>(empty: T) {
  return (value: unknown) => {
    if (typeof value !== 'string') return value;
    const v = value.replace(/\s+/g, '').toUpperCase();
    return v === '' ? empty : v;
  };
}

const name = z.string({ error: MESSAGES.name }).trim().min(1, { error: MESSAGES.name }).max(40, { error: MESSAGES.name });
const bank = z.enum(['BAC', 'BN'], { error: MESSAGES.bank });
const currency = z.enum(['CRC', 'USD'], { error: MESSAGES.currency });
const ibanValue = z.string().regex(/^CR\d{20}$/, { error: MESSAGES.iban });
const cardLast4s = z
  .array(z.string().regex(/^\d{4}$/, { error: MESSAGES.card }), { error: MESSAGES.card })
  .refine((cards) => new Set(cards).size === cards.length, { error: MESSAGES.cardRepeat });

export const NewAccount = z.object({
  name,
  bank,
  currency,
  iban: z.preprocess(normalizeIban(undefined), ibanValue.optional()),
  cardLast4s: cardLast4s.default([]),
});
export type NewAccount = z.infer<typeof NewAccount>;

/** Every field optional except `version`; `iban: null` removes the IBAN. */
export const AccountChanges = z.object({
  name: name.optional(),
  bank: bank.optional(),
  currency: currency.optional(),
  iban: z.preprocess(normalizeIban(null), ibanValue.nullable().optional()),
  cardLast4s: cardLast4s.optional(),
  version: z.number({ error: MESSAGES.version }).int().min(1, { error: MESSAGES.version }),
});
export type AccountChanges = z.infer<typeof AccountChanges>;

/** Parses the cards field of the form, "1111, 2222", into its list. */
export function parseCardList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((c) => c.trim())
    .filter(Boolean);
}
