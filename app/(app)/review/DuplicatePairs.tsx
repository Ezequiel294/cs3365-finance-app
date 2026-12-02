"use client";

import { formatMoney } from "@shared/money";
import type { Transaction } from "@shared/types";
import { useState, useTransition } from "react";
import { dismissDuplicate, mergeDuplicate } from "@/app/actions/review";
import { Button } from "@/app/ui/Button";
import { Section } from "@/app/ui/Section";
import { useToast } from "@/app/ui/Toast";

export interface Pair {
  a: Transaction;
  b: Transaction;
}

/** The "Possible duplicates" tab: each pair side by side (class diagram 2d, 01-S04). */
export function DuplicatePairs({ pairs: initial }: { pairs: Pair[] }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [pairs, setPairs] = useState<Pair[]>(initial);

  function remove(id: string) {
    setPairs((ps) => ps.filter((p) => p.a.id !== id && p.b.id !== id));
  }

  function merge(pair: Pair) {
    start(async () => {
      const r = await mergeDuplicate(pair.a.id, pair.b.id, pair.a.version, pair.b.version);
      if (r.ok) { toast("Merged into one transaction", "positive"); remove(pair.a.id); }
      else toast(r.message, "negative");
    });
  }
  function keepBoth(pair: Pair) {
    start(async () => {
      const r = await dismissDuplicate(pair.a.id, pair.a.version);
      if (r.ok) { toast("Kept as two transactions", "positive"); remove(pair.a.id); }
      else toast(r.message, "negative");
    });
  }

  if (pairs.length === 0) {
    return <p className="text-sm text-text-secondary">No possible duplicates right now.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {pairs.map((pair) => (
        <Section key={`${pair.a.id}:${pair.b.id}`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[pair.a, pair.b].map((t, i) => (
              <div key={t.id ?? i} className="rounded-[6px] border border-border p-3 text-sm">
                <div className="font-medium">{t.merchantRaw || "(no description)"}</div>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-text-secondary">
                  <dt>Amount</dt><dd className="text-text">{formatMoney(t.amountMinor, t.currency)}</dd>
                  <dt>Date</dt><dd className="text-text">{t.localDate}</dd>
                  <dt>Source</dt><dd className="text-text">{t.sources?.join(", ")}</dd>
                </dl>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => merge(pair)} pending={pending}>Same purchase, merge them</Button>
            <Button variant="secondary" onClick={() => keepBoth(pair)} pending={pending}>Different purchases, keep both</Button>
          </div>
        </Section>
      ))}
    </div>
  );
}
