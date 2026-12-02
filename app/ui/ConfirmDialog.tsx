"use client";

import { Button } from "./Button";
import { Dialog } from "./Dialog";

/** Every destructive action; states the consequence and names the action (class diagram 2b). */
export function ConfirmDialog({ open, onClose, onConfirm, title, consequence, confirmLabel, pending }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; consequence: string; confirmLabel: string; pending?: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} pending={pending} pendingLabel="Deleting…">
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">{consequence}</p>
    </Dialog>
  );
}
