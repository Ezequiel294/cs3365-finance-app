"use client";

import { NewTransaction } from "@shared/schemas/transaction";
import { CURRENCIES, type Account, type Catalog, type Currency, type Direction } from "@shared/types";
import { useMemo, useState, useTransition } from "react";
import { createTransaction } from "@/app/actions/transactions";
import { AccountDialog } from "@/app/(app)/accounts/AccountDialog";
import { Button } from "@/app/ui/Button";
import { ChipSelect } from "@/app/ui/ChipSelect";
import { Disclosure } from "@/app/ui/Disclosure";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";
import { pickerAccounts, toMinor } from "@/app/lib/quick-add";

/**
 * "Add transaction" in the app shell (01-S03). US2: money out, amount and date, the account
 * preselected when there is one, the currency following the account. US3 adds Money in and an
 * editable currency. 002 adds the category ("Choose automatically" by default) and, under
 * "More options", the tags (S2.6, FR-008, research R10).
 */
export function QuickAddTransaction({ accounts, catalog = { categories: [], tags: [] } }: { accounts: Account[]; catalog?: Catalog }) {
  const [open, setOpen] = useState(false);
  const [addingAccount, setAddingAccount] = useState(false);
  const toast = useToast();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date()), []);
  // The picker follows the accounts the layout passes in (an account added on the Accounts page
  // appears without a reload); one added from here (FR-005a) joins at once, before revalidation.
  const [addedHere, setAddedHere] = useState<Account[]>([]);
  const accts = pickerAccounts(accounts, addedHere);
  const [chosenId, setAccountId] = useState<string>("");
  const accountId = accts.some((a) => a.id === chosenId) ? chosenId : (accts[0]?.id ?? "");
  // Kept so the entry survives adding the first account (FR-005a).
  const [draft, setDraft] = useState<{ amount: string; merchant: string; date: string }>({ amount: "", merchant: "", date: today });
  const [direction, setDirection] = useState<Direction>("out");
  const [categoryId, setCategoryId] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);

  const account = accts.find((a) => a.id === accountId) ?? accts[0];
  const accountCurrency: Currency = account?.currency ?? "CRC";
  const [currencyOverride, setCurrencyOverride] = useState<Currency | undefined>(undefined);
  const currency: Currency = currencyOverride ?? accountCurrency;

  function reset() {
    setErrors({});
    setDraft({ amount: "", merchant: "", date: today });
    setDirection("out");
    setCurrencyOverride(undefined);
    setCategoryId("");
    setTagIds([]);
  }

  function submit(form: FormData) {
    const amount = String(form.get("amount") ?? "");
    const date = String(form.get("date") ?? "");
    const merchant = String(form.get("merchant") ?? "");
    setDraft({ amount, merchant, date });
    const amountMinor = toMinor(amount);
    const candidate = { accountId, direction, amountMinor: amountMinor ?? 0, currency, localDate: date, merchantRaw: merchant, ...(categoryId ? { categoryId } : {}), ...(tagIds.length ? { tagIds } : {}) };
    const parsed = NewTransaction.safeParse(candidate);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    start(async () => {
      const result = await createTransaction(parsed.data);
      if (result.ok) {
        reset();
        setOpen(false);
        toast("Transaction saved", "positive");
      } else {
        setErrors(result.fields ?? {});
        toast(result.message || "The transaction was not saved. Check your connection and try again.", "negative");
      }
    });
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Add transaction
      </Button>

      {accts.length === 0 ? (
        <Dialog
          open={open && !addingAccount}
          onClose={() => setOpen(false)}
          title="Add an account first"
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => setAddingAccount(true)}>
                Add an account
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-secondary">Every transaction belongs to an account. Add one, then your entry continues.</p>
        </Dialog>
      ) : (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="Add a transaction"
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" form="quick-add-form" variant="primary" pending={pending}>
                Save
              </Button>
            </>
          }
        >
          <form id="quick-add-form" action={submit} noValidate>
            <fieldset className="mb-4">
              <legend className="mb-1 text-sm font-medium">Direction</legend>
              <div className="inline-flex rounded-[6px] border border-border p-0.5" role="radiogroup" aria-label="Money out or money in">
                {(["out", "in"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={direction === d}
                    onClick={() => setDirection(d)}
                    className={`min-h-9 rounded-[4px] px-3 text-sm ${direction === d ? "bg-accent text-white" : "text-text-secondary"}`}
                  >
                    {d === "out" ? "Money out" : "Money in"}
                  </button>
                ))}
              </div>
            </fieldset>
            <FormField id="amount" label="Amount" error={errors.amountMinor}>
              <input {...fieldAria("amount", undefined, errors.amountMinor)} name="amount" inputMode="decimal" defaultValue={draft.amount} className={inputClass} placeholder={currency === "CRC" ? "5000" : "12.34"} autoFocus required />
            </FormField>
            <FormField id="account" label="Account">
              <select
                id="account"
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value);
                  setCurrencyOverride(undefined);
                }}
                className={inputClass}
              >
                {accts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="currency" label="Currency">
              <select id="currency" value={currency} onChange={(e) => setCurrencyOverride(e.target.value as Currency)} className={inputClass}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="date" label="Date" error={errors.localDate}>
              <input {...fieldAria("date", undefined, errors.localDate)} name="date" type="date" defaultValue={draft.date} className={inputClass} required />
            </FormField>
            <FormField id="merchant" label="Merchant or description" error={errors.merchantRaw}>
              <input {...fieldAria("merchant", undefined, errors.merchantRaw)} name="merchant" defaultValue={draft.merchant} className={inputClass} maxLength={80} />
            </FormField>
            <FormField id="category" label="Category" error={errors.categoryId}>
              <select {...fieldAria("category", undefined, errors.categoryId)} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
                <option value="">Choose automatically</option>
                {catalog.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <Disclosure summary="More options">
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Tags</legend>
                <ChipSelect label="Tags" options={catalog.tags.map((t) => ({ value: t.id, label: t.name }))} selected={tagIds} onChange={setTagIds} max={20} emptyHint="You have no tags yet." emptyHref="/settings" />
                {errors.tagIds ? (
                  <p className="mt-1 text-sm text-negative" role="alert">
                    {errors.tagIds}
                  </p>
                ) : null}
              </fieldset>
            </Disclosure>
            <p className="text-xs text-text-secondary">Defaults to {accountCurrency}, the account&apos;s currency; change it if the money arrived in another.</p>
          </form>
        </Dialog>
      )}

      <AccountDialog
        open={addingAccount}
        onClose={() => setAddingAccount(false)}
        onSaved={(created) => {
          setAddingAccount(false);
          setAddedHere((list) => [...list, created]);
          setAccountId(created.id);
          setOpen(true);
        }}
      />
    </>
  );
}
