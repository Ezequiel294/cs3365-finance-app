import { z } from "zod";
import { normalizeTicker } from "../investments";
import { MAX_QUANTITY_E8 } from "../units";

// 007 contracts/api.md "Request schemas"; data-model.md InvestmentTransaction and Broker.
const MESSAGES = {
  name: "Enter a name of 1 to 40 characters.",
  broker: "Choose a broker.",
  date: "Enter a date.",
  ticker: "Enter a ticker of 1 to 20 characters.",
  assetClass: "Choose stocks and ETFs, or crypto.",
  units: "Enter units above zero, with at most 8 decimals.",
  gross: "Enter an amount greater than zero.",
  amount: "Enter an amount greater than zero.",
  fee: "Enter a fee of zero or more.",
  flat: "Enter an amount of zero or more.",
  percent: "Enter a percentage from 0 to 99.99.",
  version: "Reload and try again.",
  nothing: "Change the date, units, amount, or fee.",
};

/** A yyyy-mm-dd date that exists (no 30 February). */
function isCalendarDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const Cents = (message: string, min: number) => z.number({ error: message }).int({ error: message }).min(min, { error: message }).max(Number.MAX_SAFE_INTEGER, { error: message });
const LocalDate = z.string({ error: MESSAGES.date }).refine(isCalendarDate, { error: MESSAGES.date });
const QuantityE8 = z.number({ error: MESSAGES.units }).int({ error: MESSAGES.units }).min(1, { error: MESSAGES.units }).max(MAX_QUANTITY_E8, { error: MESSAGES.units });
const Ticker = z
  .string({ error: MESSAGES.ticker })
  .transform(normalizeTicker)
  .pipe(z.string().min(1, { error: MESSAGES.ticker }).max(20, { error: MESSAGES.ticker }));
const AssetClassSchema = z.enum(["SECURITY", "CRYPTO"], { error: MESSAGES.assetClass });
const BrokerId = z.string({ error: MESSAGES.broker }).min(1, { error: MESSAGES.broker });

export const Fee = z.object({
  flatCents: Cents(MESSAGES.flat, 0),
  percentBps: z.number({ error: MESSAGES.percent }).int({ error: MESSAGES.percent }).min(0, { error: MESSAGES.percent }).max(9_999, { error: MESSAGES.percent }),
});
const zero = () => ({ flatCents: 0, percentBps: 0 });
const FeeOrZero = Fee.default(zero);
const ByClass = z.object({ security: FeeOrZero, crypto: FeeOrZero }).default(() => ({ security: zero(), crypto: zero() }));

/** Six fees; a missing one is {0, 0} (data-model.md Broker.fees). */
export const FeeSchedule = z.object({ deposit: FeeOrZero, withdrawal: FeeOrZero, buy: ByClass, sell: ByClass });
export type FeeSchedule = z.infer<typeof FeeSchedule>;
const zeroSchedule = () => ({ deposit: zero(), withdrawal: zero(), buy: { security: zero(), crypto: zero() }, sell: { security: zero(), crypto: zero() } });

export const NewBroker = z.object({
  name: z.string({ error: MESSAGES.name }).trim().min(1, { error: MESSAGES.name }).max(40, { error: MESSAGES.name }),
  fees: FeeSchedule.default(zeroSchedule),
});
export type NewBroker = z.infer<typeof NewBroker>;

/** A fee edit: the six fees and the version the user read (contracts/api.md). */
export const BrokerFees = z.object({
  fees: FeeSchedule,
  version: z.number({ error: MESSAGES.version }).int({ error: MESSAGES.version }).min(1, { error: MESSAGES.version }),
});
export type BrokerFees = z.infer<typeof BrokerFees>;

const common = { brokerId: BrokerId, localDate: LocalDate, commissionCents: Cents(MESSAGES.fee, 0).optional() };

export const NewBuy = z.object({
  type: z.literal("BUY"),
  ...common,
  ticker: Ticker,
  assetClass: AssetClassSchema,
  quantityE8: QuantityE8,
  grossCents: Cents(MESSAGES.gross, 1),
  name: z.string().trim().max(200).optional(),
});
export const NewSell = z.object({
  type: z.literal("SELL"),
  ...common,
  ticker: Ticker,
  // A sale takes the holding's asset class; one sent is ignored (research R14).
  assetClass: AssetClassSchema.optional(),
  quantityE8: QuantityE8,
  grossCents: Cents(MESSAGES.gross, 1),
});

export const NewDeposit = z.object({ type: z.literal("DEPOSIT"), ...common, amountCents: Cents(MESSAGES.amount, 1) });
export const NewWithdrawal = z.object({ type: z.literal("WITHDRAWAL"), ...common, amountCents: Cents(MESSAGES.amount, 1) });

/** Discriminated on `type` (contracts/api.md). */
export const NewInvestmentTransaction = z.discriminatedUnion("type", [NewDeposit, NewBuy, NewSell, NewWithdrawal]);
export type NewInvestmentTransaction = z.infer<typeof NewInvestmentTransaction>;

/** A correction: at least one field besides `version`; type, broker, and ticker cannot change. */
export const InvestmentChanges = z
  .object({
    localDate: LocalDate.optional(),
    amountCents: Cents(MESSAGES.amount, 1).optional(),
    quantityE8: QuantityE8.optional(),
    grossCents: Cents(MESSAGES.gross, 1).optional(),
    commissionCents: Cents(MESSAGES.fee, 0).optional(),
    version: z.number({ error: MESSAGES.version }).int({ error: MESSAGES.version }).min(1, { error: MESSAGES.version }),
  })
  .refine((c) => Object.keys(c).some((k) => k !== "version" && c[k as keyof typeof c] !== undefined), { error: MESSAGES.nothing, path: ["_"] });
export type InvestmentChanges = z.infer<typeof InvestmentChanges>;
