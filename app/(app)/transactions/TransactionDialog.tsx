"use client";

import { KINDS_BY_DIRECTION } from "@shared/kinds";
import { formatMoney } from "@shared/money";
import type { TransactionChanges } from "@shared/schemas/transaction";
import type { Account, Catalog, Transaction, TransactionKind } from "@shared/types";
import { useState, useTransition } from "react";
import { saveRule } from "@/app/actions/review";
import { deleteTransaction, updateTransaction } from "@/app/actions/transactions";
import { rememberQuestion, ruleSavedToast } from "@/app/lib/remember-prompt";
import { filingLabel } from "@/app/lib/filing-label";
import { Button } from "@/app/ui/Button";
import { ChipSelect } from "@/app/ui/ChipSelect";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { Money } from "@/app/ui/Money";
import { useToast } from "@/app/ui/Toast";
import { KIND_LABEL } from "./kind-labels";

const MAX_TAGS = 20;
const NO_TAGS = "You have no tags yet.";

/**
 * "Edit transaction" (class diagram 2d Transactions row 4, FR-007): category, tags, and type are
 * editable; date, account, amount, direction, description, and sources stay read-only; Delete.
 */
export function TransactionDialog({ transaction, account, catalog, onClose, onDeleted }: { transaction: Transaction; account?: Account; catalog: Catalog; onClose: () => void; onDeleted: (id: string) => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [categoryId, setCategoryId] = useState(transaction.categoryId ?? "");
  const [tagIds, setTagIds] = useState<string[]>(transaction.tagIds ?? []);
  const [kind, setKind] = useState<TransactionKind>(transaction.kind);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // After a save whose response offers a rule, the remember question (02-S05, FR-016).
  const [asking, setAsking] = useState<{ merchantKey: string; saved: Transaction; kindChanged: boolean; categoryChanged: boolean } | null>(null);
  const label = transaction.merchantRaw || KIND_LABEL[transaction.kind];
  const dateLabel = formatDate(transaction.localDate);
  const filed = filingLabel(transaction);

  function changes(): TransactionChanges | undefined {
    const c: TransactionChanges = {};
    if (categoryId && categoryId !== transaction.categoryId) c.categoryId = categoryId;
    const before = transaction.tagIds ?? [];
    if (tagIds.length !== before.length || tagIds.some((t, i) => t !== before[i])) c.tagIds = tagIds;
    if (kind !== transaction.kind) c.kind = kind;
    return Object.keys(c).length ? c : undefined;
  }

  function save() {
    const c = changes();
    if (!c) {
      onClose();
      return;
    }
    start(async () => {
      const result = await updateTransaction(transaction.id, c);
      if (result.ok) {
        const { transaction: saved, offerRule } = result.data;
        if (offerRule) {
          setAsking({ merchantKey: offerRule.merchantKey, saved, kindChanged: saved.kind !== transaction.kind, categoryChanged: saved.categoryId !== transaction.categoryId });
          return;
        }
        toast("Transaction saved", "positive");
        onClose();
        return;
      }
      setErrors(result.fields ?? {});
      if (!result.fields) toast(result.message || "The transaction was not saved. Check your connection and try again.", "negative");
    });
  }

  function remember() {
    if (!asking) return;
    const { saved, merchantKey, kindChanged } = asking;
    start(async () => {
      // The rule holds the category, the transaction's tags, and the type if it changed (FR-017).
      const result = await saveRule(merchantKey, saved.categoryId, saved.tagIds ?? [], kindChanged ? saved.kind : undefined);
      if (result.ok) {
        toast(ruleSavedToast({ merchant: saved.merchantRaw ?? "", filed: result.data.filed, typeOnly: !saved.categoryId }), "positive");
      } else {
        toast(result.message, "negative");
      }
      onClose();
    });
  }

  function confirmDelete() {
    start(async () => {
      const result = await deleteTransaction(transaction.id, transaction.version);
      if (result.ok) {
        toast("Transaction deleted", "positive");
        onDeleted(transaction.id);
      } else {
        setConfirming(false);
        toast(result.message, "negative");
      }
    });
  }

  if (asking) {
    const categoryName = catalog.categories.find((c) => c.id === asking.saved.categoryId)?.name;
    const question = rememberQuestion({
      merchant: asking.saved.merchantRaw ?? "",
      category: asking.categoryChanged || !asking.kindChanged ? categoryName : undefined,
      type: asking.kindChanged ? KIND_LABEL[asking.saved.kind] : undefined,
    });
    return (
      <Dialog
        open
        onClose={onClose}
        title="Transaction saved"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Only this one
            </Button>
            <Button variant="primary" onClick={remember} pending={pending}>
              Always
            </Button>
          </>
        }
      >
        <p className="text-sm">{question}</p>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog
        open={!confirming}
        onClose={onClose}
        title="Edit transaction"
        footer={
          <>
            <Button variant="destructive" onClick={() => setConfirming(true)} disabled={pending} className="mr-auto">
              Delete
            </Button>
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} pending={pending}>
              Save
            </Button>
          </>
        }
      >
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-text-secondary">Date</dt>
          <dd>{dateLabel}</dd>
          <dt className="text-text-secondary">Account</dt>
          <dd>{account?.name ?? transaction.accountId}</dd>
          <dt className="text-text-secondary">Amount</dt>
          <dd>
            <Money amountMinor={transaction.direction === "in" ? transaction.amountMinor : -transaction.amountMinor} currency={transaction.currency} />
          </dd>
          <dt className="text-text-secondary">Money</dt>
          <dd>{transaction.direction === "in" ? "In" : "Out"}</dd>
          <dt className="text-text-secondary">Merchant or description</dt>
          <dd>{transaction.merchantRaw || "—"}</dd>
          <dt className="text-text-secondary">Sources</dt>
          <dd>{transaction.sources.join(", ")}</dd>
        </dl>
        {filed ? <p className="mb-4 text-sm text-text-secondary">{filed}</p> : null}

        <FormField id="txn-category" label="Category" error={errors.categoryId}>
          <select {...fieldAria("txn-category", undefined, errors.categoryId)} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
            {/* No empty choice once a category is set (FR-007). */}
            {transaction.categoryId ? null : <option value="">Needs a category</option>}
            {catalog.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>

        <fieldset className="mb-4">
          <legend className="mb-1 text-sm font-medium">Tags</legend>
          <ChipSelect label="Tags" options={catalog.tags.map((t) => ({ value: t.id, label: t.name }))} selected={tagIds} onChange={setTagIds} max={MAX_TAGS} emptyHint={NO_TAGS} emptyHref="/settings" />
          {errors.tagIds ? (
            <p className="mt-1 text-sm text-negative" role="alert">
              {errors.tagIds}
            </p>
          ) : null}
        </fieldset>

        <FormField id="txn-kind" label="Type" error={errors.kind}>
          <select {...fieldAria("txn-kind", undefined, errors.kind)} value={kind} onChange={(e) => setKind(e.target.value as TransactionKind)} className={inputClass}>
            {KINDS_BY_DIRECTION[transaction.direction].map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </FormField>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={confirmDelete}
        pending={pending}
        title="Delete this transaction?"
        consequence={`${formatMoney(transaction.amountMinor, transaction.currency)} · ${label} · ${dateLabel}. It is removed from every list and total.`}
        confirmLabel="Delete"
      />
    </>
  );
}

function formatDate(localDate: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
