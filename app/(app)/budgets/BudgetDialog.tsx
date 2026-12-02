"use client";

import { BudgetChanges, NewBudget } from "@shared/schemas/budget";
import type { Budget, BudgetPeriod, Catalog, Currency } from "@shared/types";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createBudget, updateBudget } from "@/app/actions/budgets";
import { limitText, parseLimit } from "@/app/lib/budget-form";
import { Button } from "@/app/ui/Button";
import { ChipSelect } from "@/app/ui/ChipSelect";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";
import { DeleteBudgetDialog } from "./DeleteBudgetDialog";

const FILTER_HINT = "Leave both empty to count all spending. With tags, a purchase counts if it has any of them.";
const CURRENCY_FIXED = "A budget's currency can't be changed. Create a new budget for the other currency.";
const LIMIT = "Enter a limit greater than zero.";
const PERIODS: { value: BudgetPeriod; label: string }[] = [
  { value: "WEEKLY", label: "Week" },
  { value: "MONTHLY", label: "Month" },
  { value: "QUARTERLY", label: "Quarter" },
  { value: "YEARLY", label: "Year" },
  { value: "CUSTOM", label: "Custom range" },
];

function firstErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "_")] ??= i.message;
  return out;
}

/** New and edit budget (class diagram 2d, 03-S02): what was typed stays after a refused save. */
export function BudgetDialog({ budget, catalog, preselected }: { budget?: Budget; catalog: Catalog; preselected?: Currency }) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(budget);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [name, setName] = useState(budget?.name ?? "");
  const [currency, setCurrency] = useState<Currency | "">(budget?.currency ?? preselected ?? "");
  const [limit, setLimit] = useState(limitText(budget?.limitMinor));
  const [categoryIds, setCategoryIds] = useState<string[]>(budget?.categoryIds ?? []);
  const [tagIds, setTagIds] = useState<string[]>(budget?.tagIds ?? []);
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period ?? "MONTHLY");
  const [startDate, setStartDate] = useState(budget?.startDate ?? "");
  const [endDate, setEndDate] = useState(budget?.endDate ?? "");
  const [confirming, setConfirming] = useState(false);

  const close = () => router.push("/budgets");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const limitMinor = currency ? parseLimit(limit, currency) : undefined;
    const fields: Record<string, string> = {};
    if (limit.trim() !== "" && currency && limitMinor === undefined) fields.limitMinor = LIMIT;
    const draft = { name, ...(editing ? {} : { currency: currency || undefined }), limitMinor: limitMinor ?? (limit.trim() === "" ? undefined : -1), period, ...(period === "CUSTOM" ? { startDate: startDate || undefined, endDate: endDate || undefined } : {}), categoryIds, tagIds };
    const parsed = editing ? BudgetChanges.safeParse({ ...draft, version: budget!.version }) : NewBudget.safeParse(draft);
    if (!parsed.success || Object.keys(fields).length) {
      setErrors({ ...(parsed.success ? {} : firstErrors(parsed.error.issues)), ...fields });
      return;
    }
    start(async () => {
      const result = editing ? await updateBudget(budget!.id, parsed.data as BudgetChanges) : await createBudget(parsed.data as NewBudget);
      if (result.ok) {
        setErrors({});
        toast(editing ? "Budget saved" : "Budget created", "positive");
        close();
      } else {
        setErrors(result.fields && Object.keys(result.fields).length ? result.fields : { _: result.message });
      }
    });
  }

  if (confirming && budget) {
    return (
      <DeleteBudgetDialog
        budget={budget}
        open
        onClose={() => setConfirming(false)}
        onDeleted={() => {
          toast("Budget deleted", "positive");
          close();
        }}
        onError={(message) => setErrors({ _: message })}
      />
    );
  }

  return (
    <Dialog
      open
      onClose={close}
      title={editing ? "Edit budget" : "New budget"}
      footer={
        <>
          {editing ? (
            <Button variant="destructive" onClick={() => setConfirming(true)} disabled={pending}>
              Delete
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="budget-form" pending={pending} pendingLabel="Saving…">
            {editing ? "Save" : "Create budget"}
          </Button>
        </>
      }
    >
      <form id="budget-form" onSubmit={submit} noValidate>
        {errors._ ? (
          <p className="mb-4 text-sm text-negative" role="alert">
            {errors._}
          </p>
        ) : null}
        <FormField id="budget-name" label="Name" error={errors.name}>
          <input {...fieldAria("budget-name", undefined, errors.name)} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField id="budget-currency" label="Currency" hint={editing ? CURRENCY_FIXED : undefined} error={errors.currency}>
          <select {...fieldAria("budget-currency", editing ? CURRENCY_FIXED : undefined, errors.currency)} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} disabled={editing} className={inputClass}>
            <option value="" disabled>
              Choose…
            </option>
            <option value="CRC">Colones (₡)</option>
            <option value="USD">Dollars ($)</option>
          </select>
        </FormField>
        <FormField id="budget-limit" label="Limit" error={errors.limitMinor}>
          <input {...fieldAria("budget-limit", undefined, errors.limitMinor)} value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" className={inputClass} autoComplete="off" />
        </FormField>
        <FormField id="budget-period" label="Period" error={errors.period}>
          <select {...fieldAria("budget-period", undefined, errors.period)} value={period} onChange={(e) => setPeriod(e.target.value as BudgetPeriod)} className={inputClass}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </FormField>
        {period === "CUSTOM" ? (
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <FormField id="budget-start" label="Start date" error={errors.startDate}>
              <input type="date" {...fieldAria("budget-start", undefined, errors.startDate)} value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </FormField>
            <FormField id="budget-end" label="End date" error={errors.endDate}>
              <input type="date" {...fieldAria("budget-end", undefined, errors.endDate)} value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
            </FormField>
          </div>
        ) : null}
        <p id="budget-filters-hint" className="mb-2 text-xs text-text-secondary">
          {FILTER_HINT}
        </p>
        <fieldset className="mb-4 flex flex-col gap-2" aria-describedby="budget-filters-hint">
          <legend className="mb-1 text-sm font-medium">Categories</legend>
          <ChipSelect label="Categories" options={catalog.categories.map((c) => ({ value: c.id, label: c.name }))} selected={categoryIds} onChange={setCategoryIds} emptyHint="No categories yet." emptyHref="/settings" />
          {errors.categoryIds ? (
            <p className="text-sm text-negative" role="alert">
              {errors.categoryIds}
            </p>
          ) : null}
        </fieldset>
        <fieldset className="mb-4 flex flex-col gap-2" aria-describedby="budget-filters-hint">
          <legend className="mb-1 text-sm font-medium">Tags</legend>
          <ChipSelect label="Tags" options={catalog.tags.map((t) => ({ value: t.id, label: t.name }))} selected={tagIds} onChange={setTagIds} emptyHint="You have no tags yet." emptyHref="/settings" />
          {errors.tagIds ? (
            <p className="text-sm text-negative" role="alert">
              {errors.tagIds}
            </p>
          ) : null}
        </fieldset>
      </form>
    </Dialog>
  );
}
