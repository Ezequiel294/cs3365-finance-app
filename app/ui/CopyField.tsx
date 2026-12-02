"use client";

import { useState } from "react";

/** A value the user must copy (class diagram 2b). */
export function CopyField({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <button type="button" onClick={copy} className="text-sm text-accent hover:underline">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {multiline ? (
        <pre className="max-h-48 overflow-auto rounded-[6px] border border-border bg-page p-3 font-mono text-xs">{value}</pre>
      ) : (
        <code className="block overflow-x-auto rounded-[6px] border border-border bg-page p-2 font-mono text-sm">{value}</code>
      )}
    </div>
  );
}
