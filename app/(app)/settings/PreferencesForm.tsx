"use client";

import { WEEK_STARTS, type UserSettings, type WeekStart } from "@shared/types";
import { useState, useTransition, type FormEvent } from "react";
import { updateSettings } from "@/app/actions/settings";
import { Button } from "@/app/ui/Button";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

const HINT = "Weekly budgets are recalculated when you change this.";
const label = (d: WeekStart) => d.charAt(0) + d.slice(1).toLowerCase();

/** The Preferences section of Settings (class diagram 2d, 03-S10): "Week starts on" only. */
export function PreferencesForm({ settings }: { settings: UserSettings }) {
  const toast = useToast();
  const [weekStart, setWeekStart] = useState<WeekStart>(settings.weekStart);
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await updateSettings({ weekStart });
      if (r.ok) {
        setError(undefined);
        toast("Settings saved", "positive");
      } else setError(r.fields?.weekStart ?? r.message);
    });
  }

  return (
    <Section title="Preferences">
      <form onSubmit={submit} noValidate className="flex flex-col">
        <FormField id="week-start" label="Week starts on" hint={HINT} error={error}>
          <select {...fieldAria("week-start", HINT, error)} value={weekStart} onChange={(e) => setWeekStart(e.target.value as WeekStart)} className={`${inputClass} sm:max-w-xs`}>
            {WEEK_STARTS.map((d) => (
              <option key={d} value={d}>
                {label(d)}
              </option>
            ))}
          </select>
        </FormField>
        <div>
          <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">
            Save
          </Button>
        </div>
      </form>
    </Section>
  );
}
