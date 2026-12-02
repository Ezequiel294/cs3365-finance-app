"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Every create and edit form: a native <dialog> opened with showModal(). Title, fields, then
 * the buttons at the bottom right. Full screen under 640 px.
 */
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 h-full max-h-none w-full max-w-none bg-surface p-0 text-text sm:m-auto sm:h-auto sm:max-h-[90vh] sm:w-[520px] sm:rounded-[8px] sm:border sm:border-border"
    >
      {open ? (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="min-h-11 min-w-11 rounded-[6px] text-text-secondary hover:bg-page" aria-label="Close">
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-border px-4 py-3 sm:px-6">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
