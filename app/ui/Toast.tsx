"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Tone = "neutral" | "positive" | "negative";
/** One action a toast may carry (class diagram 2b), such as "Always file {merchant} this way". */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastMessage {
  id: number;
  message: string;
  tone: Tone;
  action?: ToastAction;
}

const ToastContext = createContext<(message: string, tone?: Tone, action?: ToastAction) => void>(() => {});

/** The result of an action: bottom of the screen, role="status", gone after 5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const show = useCallback((message: string, tone: Tone = "neutral", action?: ToastAction) => {
    setToasts((t) => [...t, { id: Date.now() + Math.random(), message, tone, action }]);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-6">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDone={() => setToasts((all) => all.filter((x) => x.id !== t.id))} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDone }: { toast: ToastMessage; onDone: () => void }) {
  useEffect(() => {
    // A toast with an action stays longer, so the action can be reached.
    const timer = setTimeout(onDone, toast.action ? 10000 : 5000);
    return () => clearTimeout(timer);
  }, [onDone, toast.action]);
  const tone = toast.tone === "negative" ? "text-negative" : toast.tone === "positive" ? "text-positive" : "text-text";
  return (
    <div className={`pointer-events-auto flex max-w-md flex-wrap items-center gap-x-3 gap-y-1 rounded-[8px] border border-border bg-surface px-4 py-3 text-sm shadow-md ${tone}`}>
      <span>{toast.message}</span>
      {toast.action ? (
        <button
          type="button"
          onClick={() => {
            toast.action!.onClick();
            onDone();
          }}
          className="min-h-9 font-medium text-accent underline-offset-2 hover:underline"
        >
          {toast.action.label}
        </button>
      ) : null}
    </div>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
