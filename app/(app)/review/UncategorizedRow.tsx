"use client";

import type { Category } from "@shared/types";
import { useState, useTransition, type ReactNode } from "react";
import { saveRule } from "@/app/actions/review";
import { updateTransaction } from "@/app/actions/transactions";
import { ruleSavedToast } from "@/app/lib/remember-prompt";
import { inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";

/**
 * The client part of a "To categorize" row: its category select, which files the transaction
 * at once without opening it (S3.3, FR-015, SC-001). The row's text is rendered on the server.
 */
export function UncategorizedRow({ id, label, merchant, categories, children }: { id: string; label: string; merchant?: string; categories: Category[]; children: ReactNode }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [filed, setFiled] = useState(false);

  function file(categoryId: string) {
    if (!categoryId) return;
    const name = categories.find((c) => c.id === categoryId)?.name ?? "";
    start(async () => {
      const result = await updateTransaction(id, { categoryId });
      if (!result.ok) {
        toast(result.message, "negative");
        return;
      }
      setFiled(true);
      const { transaction, offerRule } = result.data;
      // The toast offers the rule (S4.5); "Always" re-reads the list and counts (S4.9).
      const action = offerRule
        ? {
            label: `Always file ${merchant ?? label} this way`,
            onClick: async () => {
              const saved = await saveRule(offerRule.merchantKey, transaction.categoryId, transaction.tagIds ?? []);
              if (saved.ok) toast(ruleSavedToast({ merchant: merchant ?? label, filed: saved.data.filed, typeOnly: false }), "positive");
              else toast(saved.message, "negative");
            },
          }
        : undefined;
      toast(`Filed under ${name}.`, "positive", action);
    });
  }

  if (filed) return null;
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">{children}</div>
      {/* A visible label (class diagram 2b rule 8); the row's text completes it for screen readers. */}
      <div className="flex flex-col gap-1 sm:w-56">
        <label className="text-sm font-medium" htmlFor={`cat-${id}`}>
          Category<span className="sr-only"> for {label}</span>
        </label>
        <select id={`cat-${id}`} defaultValue="" disabled={pending} onChange={(e) => file(e.target.value)} className={inputClass}>
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </li>
  );
}
