"use client";

import type { Transaction } from "@shared/types";
import { useState, useTransition, type ReactNode } from "react";
import { dismissDuplicate, mergeDuplicate } from "@/app/actions/review";
import { mergeArgs } from "@/app/lib/duplicate-pair";
import { Button } from "@/app/ui/Button";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

/**
 * The client part of a "Possible duplicates" pair: its two decisions. The two sides are
 * rendered on the server and passed in as children (Constitution III).
 */
export function PairActions({ a, b, children }: { a: Transaction; b: Transaction; children: ReactNode }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [decided, setDecided] = useState(false);
  // Which transaction stays when merging; its date is the one kept (FR-029, research R3).
  const [keep, setKeep] = useState<"a" | "b">("a");

  function merge() {
    start(async () => {
      const m = mergeArgs({ a, b }, keep);
      const r = await mergeDuplicate(m.keepId, m.dropId, m.keepVersion, m.dropVersion);
      if (r.ok) { toast("Merged into one transaction", "positive"); setDecided(true); }
      else toast(r.message, "negative");
    });
  }
  function keepBoth() {
    start(async () => {
      const r = await dismissDuplicate(a.id, a.version);
      if (r.ok) { toast("Kept as two transactions", "positive"); setDecided(true); }
      else toast(r.message, "negative");
    });
  }

  if (decided) return null;
  return (
    <Section>
      {children}
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium">If they are the same purchase, keep</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(["a", "b"] as const).map((side) => {
            const t = side === "a" ? a : b;
            return (
              <label key={side} className="inline-flex min-h-9 items-center gap-2">
                <input type="radio" name={`keep-${a.id}`} value={side} checked={keep === side} onChange={() => setKeep(side)} />
                {side === "a" ? "The first" : "The second"} ({t.localDate})
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={merge} pending={pending}>Same purchase, merge them</Button>
        <Button variant="secondary" onClick={keepBoth} pending={pending}>Different purchases, keep both</Button>
      </div>
    </Section>
  );
}
