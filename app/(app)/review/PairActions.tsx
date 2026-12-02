"use client";

import type { Transaction } from "@shared/types";
import { useState, useTransition, type ReactNode } from "react";
import { dismissDuplicate, mergeDuplicate } from "@/app/actions/review";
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

  function merge() {
    start(async () => {
      const r = await mergeDuplicate(a.id, b.id, a.version, b.version);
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
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" onClick={merge} pending={pending}>Same purchase, merge them</Button>
        <Button variant="secondary" onClick={keepBoth} pending={pending}>Different purchases, keep both</Button>
      </div>
    </Section>
  );
}
