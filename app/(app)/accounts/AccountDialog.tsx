"use client";

import { NewAccount, parseCardList } from "@shared/schemas/account";
import { BANKS, BANK_NAMES, CURRENCIES, type Account, type Bank, type Currency } from "@shared/types";
import { useState, useTransition } from "react";
import { createAccount, updateAccount } from "@/app/actions/accounts";
import { Button } from "@/app/ui/Button";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";

export interface AccountDialogProps {
  open: boolean;
  onClose: () => void;
  account?: Account;
  /** Called with the saved account, so a caller (quick-add in US2) can continue with it. */
  onSaved?: (account: Account) => void;
}

const IBAN_HINT = "Optional. Lets transfers to this account be recognized as your own.";
const CARDS_HINT = "Last 4 digits of each card, separated by commas. Bank alert emails name the card, so this is how they find the account.";

export function AccountDialog({ open, onClose, account, onSaved }: AccountDialogProps) {
  const editing = Boolean(account);
  const locked = (account?.transactionCount ?? 0) > 0;
  const toast = useToast();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bank, setBank] = useState<Bank>(account?.bank ?? "BAC");
  const [currency, setCurrency] = useState<Currency>(account?.currency ?? "CRC");

  function submit(form: FormData) {
    const raw = {
      name: String(form.get("name") ?? ""),
      bank,
      currency,
      iban: String(form.get("iban") ?? ""),
      cardLast4s: parseCardList(String(form.get("cards") ?? "")),
    };
    const parsed = NewAccount.safeParse(raw);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    start(async () => {
      const result = editing
        ? await updateAccount(account!.id, { ...parsed.data, iban: parsed.data.iban ?? null, version: account!.version })
        : await createAccount(parsed.data);
      if (result.ok) {
        setErrors({});
        toast(editing ? "Account updated" : "Account added", "positive");
        onSaved?.(result.data);
        onClose();
      } else {
        setErrors(result.fields ?? {});
        if (!result.fields) toast(result.message, "negative");
      }
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Edit account" : "Add an account"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="account-form" variant="primary" pending={pending}>
            {editing ? "Save changes" : "Add account"}
          </Button>
        </>
      }
    >
      <form id="account-form" action={submit} noValidate>
        <FormField id="name" label="Name" error={errors.name}>
          <input {...fieldAria("name", undefined, errors.name)} name="name" defaultValue={account?.name} className={inputClass} placeholder="BAC colones" required />
        </FormField>
        <FormField id="bank" label="Bank" error={errors.bank}>
          <select {...fieldAria("bank", undefined, errors.bank)} value={bank} onChange={(e) => setBank(e.target.value as Bank)} disabled={locked} className={inputClass}>
            {BANKS.map((b) => (
              <option key={b} value={b}>
                {BANK_NAMES[b]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="currency" label="Currency" error={errors.currency}>
          <select {...fieldAria("currency", undefined, errors.currency)} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} disabled={locked} className={inputClass}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FormField>
        {locked ? <p className="mb-4 -mt-2 text-xs text-text-secondary">The bank and currency can&apos;t change once the account has transactions.</p> : null}
        <FormField id="iban" label="IBAN" hint={IBAN_HINT} error={errors.iban}>
          <input {...fieldAria("iban", IBAN_HINT, errors.iban)} name="iban" defaultValue={account?.iban} className={`${inputClass} font-mono`} placeholder="CR00 0102 0000 0123 4567 81" inputMode="text" />
        </FormField>
        <FormField id="cards" label="Cards" hint={CARDS_HINT} error={errors.cardLast4s}>
          <input {...fieldAria("cards", CARDS_HINT, errors.cardLast4s)} name="cards" defaultValue={account?.cardLast4s.join(", ")} className={`${inputClass} font-mono`} placeholder="1111, 2222" inputMode="numeric" />
        </FormField>
      </form>
    </Dialog>
  );
}
