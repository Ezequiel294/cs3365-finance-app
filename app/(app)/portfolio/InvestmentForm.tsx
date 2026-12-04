"use client";

import { feeFor, grossUp, suggest } from "@shared/fees";
import { normalizeTicker } from "@shared/investments";
import { InvestmentChanges, NewInvestmentTransaction } from "@shared/schemas/investment";
import type { AssetClass, Broker, Holding, InvestmentTransaction, InvestmentType, Quote } from "@shared/types";
import { parseUnits } from "@shared/units";
import { useState, useTransition } from "react";
import { correctInvestment, quote as lookUp, recordInvestment } from "@/app/actions/investments";
import { centsInput, grossFromPrice, parseCents } from "@/app/lib/investment-form";
import { ASSET_CLASS_NAMES, FEE_LABEL, TICKER_HINT, assetClassFixed, buySaved, depositChoices, depositSaved, netArrives, saleSaved, unitsText, usd, withdrawalSaved } from "@/app/lib/portfolio-labels";
import { Button } from "@/app/ui/Button";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";

type HoldingRef = Pick<Holding, "brokerId" | "ticker" | "assetClass">;

const TABS: { value: InvestmentType; label: string }[] = [
  { value: "DEPOSIT", label: "Deposit" },
  { value: "BUY", label: "Buy" },
  { value: "SELL", label: "Sell" },
  { value: "WITHDRAWAL", label: "Withdrawal" },
];

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0])] ??= i.message;
  return out;
}

/**
 * Records a deposit, a buy, a sell, or a withdrawal, or corrects one (class diagram §2d
 * InvestmentForm). A deposit is entered as the amount sent or the amount that arrived (FR-027). Units are parsed
 * from their text to 8 decimals; leaving the ticker field looks it up, and the lookup never
 * blocks saving (FR-008). The date defaults to today in Costa Rica and cannot be later (R13).
 */
export function InvestmentForm({ brokers, holdings, today, correcting, onClose }: { brokers: Broker[]; holdings: HoldingRef[]; today: string; correcting?: InvestmentTransaction; onClose: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [type, setType] = useState<InvestmentType>(correcting?.type ?? "BUY");
  const [amount, setAmount] = useState(correcting?.amountCents ? centsInput(correcting.amountCents) : "");
  const [arrived, setArrived] = useState(false);
  const [brokerId, setBrokerId] = useState(correcting?.brokerId ?? brokers[0]?.id ?? "");
  const [ticker, setTicker] = useState(correcting?.ticker ?? "");
  const [assetClass, setAssetClass] = useState<AssetClass>(correcting?.assetClass ?? "SECURITY");
  const [units, setUnits] = useState(correcting?.quantityE8 ? unitsText(correcting.quantityE8) : "");
  const [gross, setGross] = useState(correcting?.grossCents ? centsInput(correcting.grossCents) : "");
  const [date, setDate] = useState(correcting?.localDate ?? today);
  const [fee, setFee] = useState("");
  const [feeEdited, setFeeEdited] = useState(false);
  const [found, setFound] = useState<Quote | null>(null);
  const [lookup, setLookup] = useState<string | null>(null);

  const broker = brokers.find((b) => b.id === brokerId);
  const held = holdings.find((h) => h.brokerId === brokerId && h.ticker === normalizeTicker(ticker));
  const classFixed = Boolean(held) || Boolean(correcting);
  const shownClass = held?.assetClass ?? assetClass;

  // The fee suggested from the broker's schedule, as the API derives it (FR-026, FR-029); on a
  // correction only when the gross changed and the stored fee was suggested (research R5).
  const cashType = type === "DEPOSIT" || type === "WITHDRAWAL";
  const typedAmount = parseCents(amount);
  // An amount that arrived is grossed up to the amount sent (FR-027); the API derives the fee from it.
  const sentCents = type === "DEPOSIT" && arrived && broker && typedAmount ? grossUp(feeFor(broker.fees, "DEPOSIT", undefined), typedAmount).sentCents : typedAmount;
  const base = cashType ? sentCents : parseCents(gross);
  const keepsStored = correcting && (correcting.commissionSource === "manual" || base === (cashType ? correcting.amountCents : correcting.grossCents));
  const suggestion = broker && base ? suggest(broker, type, cashType ? undefined : shownClass, base) : null;
  const shownFee = feeEdited ? fee : keepsStored ? centsInput(correcting!.commissionCents) : suggestion ? centsInput(suggestion.commissionCents) : "";
  const storedHint = feeEdited ? undefined : keepsStored ? (correcting!.commissionSource === "manual" ? "The fee you typed is kept." : "The stored fee is kept.") : suggestion?.explanation;
  const shownFeeCents = parseCents(shownFee, true);
  const arrives = type === "DEPOSIT" && broker && base && shownFeeCents !== null ? netArrives(base - shownFeeCents, broker.name) : undefined;
  const feeHint = [storedHint, arrives].filter(Boolean).join(" · ") || undefined;

  async function onTickerBlur() {
    const t = normalizeTicker(ticker);
    if (!t || type !== "BUY" || correcting) return;
    setLookup("Looking up…");
    const r = await lookUp(t);
    if (!r.ok) {
      setFound(null);
      setLookup(r.code === "NOT_FOUND" ? `${r.message}. You can still save.` : "Prices are unavailable right now. You can still save.");
      return;
    }
    setFound(r.data);
    setLookup(null);
    if (!held) setAssetClass(r.data.assetClass);
    const e8 = parseUnits(units);
    if (e8) setGross(centsInput(grossFromPrice(e8, r.data.priceMicros)));
  }

  function onUnitsChange(text: string) {
    setUnits(text);
    const e8 = parseUnits(text);
    if (found && e8) setGross(centsInput(grossFromPrice(e8, found.priceMicros)));
  }

  function submitCash() {
    const feeCents = feeEdited ? parseCents(fee, true) : undefined;
    const local: Record<string, string> = {};
    if (sentCents === null || !broker) local.amountCents = "Enter an amount greater than zero.";
    if (feeEdited && feeCents === null) local.commissionCents = "Enter a fee of zero or more.";
    if (date > today) local.localDate = "The date can't be after today.";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    const typedFee = feeEdited && feeCents !== null && feeCents !== undefined ? { commissionCents: feeCents } : {};
    start(async () => {
      if (correcting) {
        const changes = {
          ...(date !== correcting.localDate ? { localDate: date } : {}),
          ...(sentCents !== correcting.amountCents ? { amountCents: sentCents! } : {}),
          ...typedFee,
          version: correcting.version,
        };
        const parsed = InvestmentChanges.safeParse(changes);
        if (!parsed.success) return setErrors(issues(parsed.error));
        const r = await correctInvestment(correcting.id, parsed.data);
        if (r.ok) {
          toast("Transaction corrected", "positive");
          onClose();
        } else {
          setErrors(r.fields ?? {});
          if (!r.fields) toast(r.message, "negative");
        }
        return;
      }
      const parsed = NewInvestmentTransaction.safeParse({
        type,
        brokerId,
        localDate: date,
        amountCents: sentCents!,
        ...typedFee,
      });
      if (!parsed.success) return setErrors(issues(parsed.error));
      const r = await recordInvestment(parsed.data);
      if (r.ok) {
        const t = r.data.transaction;
        const a = {
          amountCents: t.amountCents!,
          commissionCents: t.commissionCents,
        };
        toast(
          t.type === "DEPOSIT"
            ? depositSaved({
                ...a,
                cashCents: r.data.cashCents ?? 0,
                brokerName: broker!.name,
              })
            : withdrawalSaved(a),
          "positive",
        );
        onClose();
      } else {
        setErrors(r.fields ?? {});
        if (!r.fields) toast(r.message, "negative");
      }
    });
  }

  function submit() {
    if (cashType) return submitCash();
    const e8 = parseUnits(units);
    const grossCents = parseCents(gross);
    const feeCents = feeEdited ? parseCents(fee, true) : undefined;
    const local: Record<string, string> = {};
    if (!e8) local.quantityE8 = "Enter units above zero, with at most 8 decimals.";
    if (grossCents === null) local.grossCents = "Enter an amount greater than zero.";
    if (feeEdited && feeCents === null) local.commissionCents = "Enter a fee of zero or more.";
    if (date > today) local.localDate = "The date can't be after today.";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    start(async () => {
      if (correcting) {
        const changes = {
          ...(date !== correcting.localDate ? { localDate: date } : {}),
          ...(e8 !== correcting.quantityE8 ? { quantityE8: e8! } : {}),
          ...(grossCents !== correcting.grossCents ? { grossCents: grossCents! } : {}),
          ...(feeEdited && feeCents !== null ? { commissionCents: feeCents } : {}),
          version: correcting.version,
        };
        const parsed = InvestmentChanges.safeParse(changes);
        if (!parsed.success) {
          setErrors(issues(parsed.error));
          return;
        }
        const r = await correctInvestment(correcting.id, parsed.data);
        if (r.ok) {
          toast("Transaction corrected", "positive");
          onClose();
        } else {
          setErrors(r.fields ?? (r.code === "SALE_TOO_LARGE" ? { quantityE8: r.message } : {}));
          if (!r.fields) toast(r.message, "negative");
        }
        return;
      }
      const input = {
        type,
        brokerId,
        localDate: date,
        ticker,
        quantityE8: e8!,
        grossCents: grossCents!,
        ...(type === "BUY"
          ? {
              assetClass: shownClass,
              ...(found?.name ? { name: found.name } : {}),
            }
          : {}),
        ...(feeEdited && feeCents !== null && feeCents !== undefined ? { commissionCents: feeCents } : {}),
      };
      const parsed = NewInvestmentTransaction.safeParse(input);
      if (!parsed.success) {
        setErrors(issues(parsed.error));
        return;
      }
      const r = await recordInvestment(parsed.data);
      if (r.ok) {
        const t = r.data.transaction;
        const trade = {
          ticker: t.ticker!,
          quantityE8: t.quantityE8!,
          grossCents: t.grossCents!,
          commissionCents: t.commissionCents,
        };
        toast(t.type === "BUY" ? buySaved(trade) : saleSaved(trade), "positive");
        onClose();
      } else {
        setErrors(r.fields ?? (r.code === "SALE_TOO_LARGE" ? { quantityE8: r.message } : {}));
        if (!r.fields) toast(r.message, "negative");
      }
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={correcting ? "Correct a transaction" : "Record a transaction"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="investment-form" variant="primary" pending={pending}>
            Save
          </Button>
        </>
      }
    >
      {!correcting ? (
        <div role="tablist" aria-label="Type" className="mb-4 flex gap-1 border-b border-border">
          {TABS.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={type === t.value} onClick={() => setType(t.value)} className={`min-h-11 border-b-2 px-3 text-sm ${type === t.value ? "border-accent font-semibold" : "border-transparent text-text-secondary"}`}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      <form id="investment-form" action={submit} noValidate>
        <FormField id="inv-broker" label="Broker" error={errors.brokerId}>
          <select {...fieldAria("inv-broker", undefined, errors.brokerId)} value={brokerId} onChange={(e) => setBrokerId(e.target.value)} disabled={Boolean(correcting)} className={inputClass}>
            {brokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </FormField>
        {cashType ? (
          <>
            {type === "DEPOSIT" && !correcting && broker ? (
              <fieldset className="mb-4">
                <legend className="mb-1 text-sm font-medium">Amount</legend>
                {([false, true] as const).map((a) => (
                  <label key={String(a)} className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="radio" name="deposit-mode" checked={arrived === a} onChange={() => setArrived(a)} />
                    {a ? depositChoices(broker.name).arrived : depositChoices(broker.name).sent}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <FormField id="inv-amount" label="Amount (USD)" hint={arrived && sentCents ? `${usd(sentCents)} sent` : undefined} error={errors.amountCents}>
              <input {...fieldAria("inv-amount", arrived && sentCents ? `${usd(sentCents)} sent` : undefined, errors.amountCents)} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} inputMode="decimal" placeholder="300.00" />
            </FormField>
          </>
        ) : (
          <>
            <FormField id="inv-ticker" label="Ticker" hint={lookup ?? (found ? `${found.name ?? found.symbol} · ${found.instrumentType} · ${usd(Math.round(found.priceMicros / 10_000))}` : TICKER_HINT)} error={errors.ticker}>
              <input {...fieldAria("inv-ticker", TICKER_HINT, errors.ticker)} value={ticker} onChange={(e) => setTicker(e.target.value)} onBlur={onTickerBlur} disabled={Boolean(correcting)} className={`${inputClass} uppercase`} placeholder="VT" autoCapitalize="characters" />
            </FormField>
            {type === "BUY" ? (
              <FormField id="inv-class" label="Asset class" hint={held && broker ? assetClassFixed(held.ticker, broker.name, held.assetClass) : undefined} error={errors.assetClass}>
                <select {...fieldAria("inv-class", undefined, errors.assetClass)} value={shownClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)} disabled={classFixed} className={inputClass}>
                  {(Object.keys(ASSET_CLASS_NAMES) as AssetClass[]).map((c) => (
                    <option key={c} value={c}>
                      {ASSET_CLASS_NAMES[c]}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : null}
            <FormField id="inv-units" label="Units" hint="Up to 8 decimals" error={errors.quantityE8}>
              <input {...fieldAria("inv-units", "Up to 8 decimals", errors.quantityE8)} value={units} onChange={(e) => onUnitsChange(e.target.value)} className={inputClass} inputMode="decimal" placeholder="0.6533" />
            </FormField>
            <FormField id="inv-gross" label="Gross value (USD)" hint="Units × price, before fees" error={errors.grossCents}>
              <input {...fieldAria("inv-gross", "Units × price, before fees", errors.grossCents)} value={gross} onChange={(e) => setGross(e.target.value)} className={inputClass} inputMode="decimal" placeholder="101.22" />
            </FormField>
          </>
        )}
        <FormField id="inv-date" label="Date" error={errors.localDate}>
          <input {...fieldAria("inv-date", undefined, errors.localDate)} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </FormField>
        <FormField id="inv-fee" label={FEE_LABEL} hint={feeHint} error={errors.commissionCents}>
          <input
            {...fieldAria("inv-fee", feeHint, errors.commissionCents)}
            value={shownFee}
            onChange={(e) => {
              setFee(e.target.value);
              setFeeEdited(true);
            }}
            className={inputClass}
            inputMode="decimal"
            placeholder="0.00"
          />
        </FormField>
      </form>
    </Dialog>
  );
}
