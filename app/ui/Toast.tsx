"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Tone = "neutral" | "positive" | "negative";
interface ToastMessage {
  id: number;
  message: string;
  tone: Tone;
}

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

/** The result of an action: bottom of the screen, role="status", gone after 5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const show = useCallback((message: string, tone: Tone = "neutral") => {
    setToasts((t) => [...t, { id: Date.now() + Math.random(), message, tone }]);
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
    const timer = setTimeout(onDone, 5000);
    return () => clearTimeout(timer);
  }, [onDone]);
  const tone = toast.tone === "negative" ? "text-negative" : toast.tone === "positive" ? "text-positive" : "text-text";
  return <div className={`pointer-events-auto max-w-md rounded-[8px] border border-border bg-surface px-4 py-3 text-sm shadow-md ${tone}`}>{toast.message}</div>;
}

export function useToast() {
  return useContext(ToastContext);
}
