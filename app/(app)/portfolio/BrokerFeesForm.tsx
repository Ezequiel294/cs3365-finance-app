"use client";

import { parsePercent, percentText } from "@shared/fees";
import { BrokerFees, NewBroker } from "@shared/schemas/investment";
import type { Broker, Fee, FeeSchedule } from "@shared/types";
import { useState, useTransition } from "react";
import { createBroker, updateBroker } from "@/app/actions/investments";
import { centsInput, parseCents } from "@/app/lib/investment-form";
import { BROKER_ADDED, FEES_SAVED, FEE_KINDS, feeAt, feeError, type FeeKey } from "@/app/lib/portfolio-labels";
import { Button } from "@/app/ui/Button";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";

type Typed = Record<FeeKey, { flat: string; percent: string }>;

function typedFrom(fees?: FeeSchedule): Typed {
  return Object.fromEntries(
    FEE_KINDS.map(({ key }) => {
      const f = fees ? feeAt(fees, key) : { flatCents: 0, percentBps: 0 };
      return [key, { flat: centsInput(f.flatCents), percent: percentText(f.percentBps).replace("%", "") }];
    }),
  ) as Typed;
}

/** The six fees from the typed text; the field errors name each fee that is not a valid amount. */
function scheduleFrom(typed: Typed): { fees?: FeeSchedule; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const fee = (key: FeeKey): Fee => {
    const flat = parseCents(typed[key].flat || "0", true);
    const pct = parsePercent(typed[key].percent);
    if (flat === null) errors[`fees.${key}.flatCents`] = feeError(`fees.${key}.flatCents`);
    if (pct === null) errors[`fees.${key}.percentBps`] = feeError(`fees.${key}.percentBps`);
    return { flatCents: flat ?? 0, percentBps: pct ?? 0 };
  };
  const fees: FeeSchedule = {
    deposit: fee("deposit"),
    withdrawal: fee("withdrawal"),
    buy: { security: fee("buy.security"), crypto: fee("buy.crypto") },
    sell: { security: fee("sell.security"), crypto: fee("sell.crypto") },
  };
  return Object.keys(errors).length ? { errors } : { fees, errors };
}

/**
 * Adds a broker with its six fees, or edits the fees of `broker` (07-S03). Each fee is a flat
 * amount plus a percentage under 100%; a refused fee is named (S3.4), and an edit made against
 * an older version is refused with "reload and try again" (S3.5).
 */
export function BrokerFeesForm({ broker, onClose }: { broker?: Broker; onClose: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [name, setName] = useState(broker?.name ?? "");
  const [typed, setTyped] = useState<Typed>(() => typedFrom(broker?.fees));

  function set(key: FeeKey, part: "flat" | "percent", value: string) {
    setTyped((t) => ({ ...t, [key]: { ...t[key], [part]: value } }));
  }

  function submit() {
    const { fees, errors: feeErrors } = scheduleFrom(typed);
    if (!fees) {
      setErrors(feeErrors);
      return;
    }
    const parsed = broker ? BrokerFees.safeParse({ fees, version: broker.version }) : NewBroker.safeParse({ name, fees });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path.map(String).join(".");
        next[path] ??= path.startsWith("fees.") ? feeError(path) : issue.message;
      }
      setErrors(next);
      return;
    }
    start(async () => {
      const result = broker ? await updateBroker(broker.id, fees, broker.version) : await createBroker(parsed.data as NewBroker);
      if (result.ok) {
        toast(broker ? FEES_SAVED : BROKER_ADDED, "positive");
        onClose();
      } else {
        const fields = Object.fromEntries(Object.entries(result.fields ?? {}).map(([k, v]) => [k, k.startsWith("fees.") ? feeError(k) : v]));
        setErrors(fields);
        if (!result.fields) toast(result.message, "negative");
      }
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={broker ? `Fees at ${broker.name}` : "Add a broker"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="broker-form" variant="primary" pending={pending}>
            {broker ? "Save fees" : "Add broker"}
          </Button>
        </>
      }
    >
      <form id="broker-form" action={submit} noValidate>
        {broker ? null : (
          <FormField id="broker-name" label="Name" error={errors.name}>
            <input {...fieldAria("broker-name", undefined, errors.name)} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Hapi" maxLength={40} required />
          </FormField>
        )}
        <p className="mb-3 text-xs text-text-secondary">Each fee is a flat amount in dollars plus a percentage. Leave a fee at 0 if the broker does not charge it.</p>
        {FEE_KINDS.map(({ key, label }) => {
          const flatErr = errors[`fees.${key}.flatCents`];
          const pctErr = errors[`fees.${key}.percentBps`];
          const id = `fee-${key.replace(".", "-")}`;
          return (
            <fieldset key={key} className="mb-3">
              <legend className="mb-1 text-sm font-medium">{label}</legend>
              <div className="grid grid-cols-2 gap-2">
                <FormField id={`${id}-flat`} label="Flat (USD)" error={flatErr}>
                  <input {...fieldAria(`${id}-flat`, undefined, flatErr)} value={typed[key].flat} onChange={(e) => set(key, "flat", e.target.value)} className={inputClass} inputMode="decimal" />
                </FormField>
                <FormField id={`${id}-pct`} label="Percent" error={pctErr}>
                  <input {...fieldAria(`${id}-pct`, undefined, pctErr)} value={typed[key].percent} onChange={(e) => set(key, "percent", e.target.value)} className={inputClass} inputMode="decimal" />
                </FormField>
              </div>
            </fieldset>
          );
        })}
      </form>
    </Dialog>
  );
}
