"use client";

import type { Budget } from "@shared/types";
import { useTransition } from "react";
import { deleteBudget } from "@/app/actions/budgets";
import { ConfirmDialog } from "@/app/ui/ConfirmDialog";

const CONSEQUENCE = "Its progress will be removed. Your transactions, categories, tags, and other budgets stay as they are.";

/** The confirmation of research R10 (03-S15); `onDeleted` closes the edit dialog. */
export function DeleteBudgetDialog({ budget, open, onClose, onDeleted, onError }: { budget: Budget; open: boolean; onClose: () => void; onDeleted: () => void; onError: (message: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={`Delete ${budget.name}?`}
      consequence={CONSEQUENCE}
      confirmLabel="Delete budget"
      pending={pending}
      onConfirm={() =>
        start(async () => {
          const r = await deleteBudget(budget.id, budget.version);
          if (r.ok) {
            onDeleted();
          } else {
            onClose();
            onError(r.message);
          }
        })
      }
    />
  );
}
