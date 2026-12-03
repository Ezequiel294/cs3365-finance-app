"use client";

import { WEEK_STARTS, type Currency, type UserSettings, type WeekStart } from "@shared/types";
import { useState, useTransition, type FormEvent } from "react";
import { updateSettings } from "@/app/actions/settings";
import { Button } from "@/app/ui/Button";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

const HINT = "Weekly budgets are recalculated when you change this.";
const COMBINED_HINT = "Used only where colones and dollars are added together. Every amount still shows in its own currency.";
const CURRENCY_LABEL: Record<Currency, string> = { CRC: "Colones", USD: "Dollars" };
const label = (d: WeekStart) => d.charAt(0) + d.slice(1).toLowerCase();

/**
 * The Preferences section of Settings (class diagram 2d): "Week starts on" (03-S10) and, for a
 * user with both currencies, "Combined figures in" with the latest rate under it (05-S02).
 */
export function PreferencesForm({ settings, showCombined = false, rateLine }: { settings: UserSettings; showCombined?: boolean; rateLine?: string }) {
  const toast = useToast();
  const [weekStart, setWeekStart] = useState<WeekStart>(settings.weekStart);
  const [combinedCurrency, setCombinedCurrency] = useState<Currency>(settings.combinedCurrency ?? "CRC");
  const [errors, setErrors] = useState<{ weekStart?: string; combinedCurrency?: string }>({});
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await updateSettings(showCombined ? { weekStart, combinedCurrency } : { weekStart });
      if (r.ok) {
        setErrors({});
        toast("Settings saved", "positive");
      } else setErrors({ weekStart: r.fields?.weekStart ?? (r.fields?.combinedCurrency ? undefined : r.message), combinedCurrency: r.fields?.combinedCurrency });
    });
  }

  return (
    <Section title="Preferences">
      <form onSubmit={submit} noValidate className="flex flex-col">
        <FormField id="week-start" label="Week starts on" hint={HINT} error={errors.weekStart}>
          <select {...fieldAria("week-start", HINT, errors.weekStart)} value={weekStart} onChange={(e) => setWeekStart(e.target.value as WeekStart)} className={`${inputClass} sm:max-w-xs`}>
            {WEEK_STARTS.map((d) => (
              <option key={d} value={d}>
                {label(d)}
              </option>
            ))}
          </select>
        </FormField>
        {showCombined ? (
          <FormField id="combined-currency" label="Combined figures in" hint={COMBINED_HINT} error={errors.combinedCurrency}>
            <select {...fieldAria("combined-currency", COMBINED_HINT, errors.combinedCurrency)} value={combinedCurrency} onChange={(e) => setCombinedCurrency(e.target.value as Currency)} className={`${inputClass} sm:max-w-xs`}>
              {(["CRC", "USD"] as Currency[]).map((c) => (
                <option key={c} value={c}>
                  {CURRENCY_LABEL[c]}
                </option>
              ))}
            </select>
            {rateLine ? <p className="text-sm text-text-secondary">{rateLine}</p> : null}
          </FormField>
        ) : null}
        <div>
          <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">
            Save
          </Button>
        </div>
      </form>
    </Section>
  );
}
