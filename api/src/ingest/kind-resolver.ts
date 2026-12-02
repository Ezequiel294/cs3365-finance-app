import type { TransactionKind } from "@shared/types";
import type { KindRule } from "./types";

interface Candidate {
  direction: "out" | "in";
  merchantRaw: string;
}

/** Walks a template's kind rules; the first that matches sets the kind (bank-formats.md §4). */
export const KindResolver = {
  resolve(parsed: Candidate, rules: KindRule[], ownIbans: string[], holderName: string): TransactionKind {
    const ibanDigits = ownIbans.map((i) => i.replace(/\D/g, ""));
    for (const rule of rules) {
      if (rule.direction !== parsed.direction) continue;
      const match = parsed.merchantRaw.match(rule.pattern);
      if (!match) continue;
      if (rule.when === "ownAccount") {
        const localNumber = match[1];
        if (!localNumber || !ibanDigits.some((d) => d.includes(localNumber))) continue;
      }
      if (rule.when === "holderName") {
        const counterparty = (match[1] ?? "").replace(/_/g, " ").trim().toUpperCase();
        if (counterparty.length < 10 || !holderName.toUpperCase().startsWith(counterparty)) continue;
      }
      return rule.kind;
    }
    return parsed.direction === "out" ? "purchase" : "income";
  },
};
