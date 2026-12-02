import { describe, expect, it } from "vitest";
import { Normalizer } from "../../src/categorize/normalizer";
import { RuleService } from "../../src/services/rule-service";
import { TransactionService } from "../../src/services/transaction-service";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference, globalCategories } from "../helpers/fake-reference";
import { FakeTransactions } from "../helpers/fake-transactions";

/**
 * SC-003 (research R11, Clarification 3): 30 corrections answered "Always" on a recorded set,
 * then 3 new transactions per merchant whose text varies in case, padding, and store number.
 * At least 80% must get the category the script expects. The product stores no figure.
 */
const USER = "user-1";
const CATS = ["groceries", "eating-out", "transport", "fuel", "utilities", "phone-internet", "subscriptions", "clothing", "education", "entertainment", "travel", "health", "gifts-donations", "bank-fees", "other"];
const NAMES = ["AUTOMERCADO ESCAZU", "MAS X MENOS SABANA", "PALI DESAMPARADOS", "UBER TRIP", "DIDI RIDES", "GASOLINERA DELTA", "ICE ELECTRICIDAD", "AYA AGUA", "KOLBI POSTPAGO", "LIBERTY MOVIL", "SPOTIFY", "NETFLIX", "ZARA MULTIPLAZA", "UNIVERSAL LIBRERIA", "CINEPOLIS LINCOLN", "VOLARIS VUELOS", "FARMACIA FISCHEL", "CRUZ ROJA DONACION", "COMISION BAC", "SODA TIPICA", "WALMART CURRIDABAT", "PRICESMART ESCAZU", "TAXI AEROPUERTO", "TOTAL GAS", "CNFL LUZ", "TIGO HOGAR", "AMAZON PRIME", "PULL BEAR", "UCR MATRICULA", "STEAM GAMES"];

function variants(name: string, i: number): string[] {
  const store = String(10 + i);
  return [`${name} ${store}`, `${name.toLowerCase()}  ${Number(store) + 3}`, `  ${name}-0${i % 9}`, `${name.replace(/ /g, "  ")} ${i}`];
}

describe("SC-003 categorization accuracy (scripted)", () => {
  it("files at least 80% of new transactions from merchants seen before with the expected category", async () => {
    const ref = new FakeReference();
    ref.seed(USER, account({ id: "acc-1", transactionCount: 0 }));
    ref.seedGlobal(...globalCategories());
    const txns = new FakeTransactions();
    const aggs = new FakeAggregates();
    let n = 0;
    const clock = { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" };
    const service = new TransactionService({ reference: ref, catalog: ref, transactions: txns, aggregates: aggs, clock, newId: () => `t-${++n}`, store: { async transactWrite(i: unknown[]) { txns.apply(i); ref.apply(i); aggs.apply(i); } } });
    const rules = new RuleService({ rules: ref, catalog: ref, transactions: service, clock });
    const entry = (merchantRaw: string) => service.create(USER, { accountId: "acc-1", direction: "out", amountMinor: 1000, currency: "CRC", localDate: "2026-11-20", merchantRaw });

    const expected = new Map<string, string>();
    for (const [i, name] of NAMES.entries()) {
      const category = CATS[i % CATS.length];
      expected.set(name, category);
      const [first] = variants(name, i);
      const t = await entry(first);
      const { offerRule } = await service.update(USER, t.id, { categoryId: category }, "user");
      expect(offerRule?.merchantKey).toBe(Normalizer.normalize(first));
      await rules.upsert(USER, offerRule!.merchantKey, { categoryId: category, tagIds: [] });
    }
    expect(await ref.listRules(USER)).toHaveLength(30);

    let right = 0;
    let total = 0;
    for (const [i, name] of NAMES.entries()) {
      for (const text of variants(name, i).slice(1)) {
        const t = await entry(text);
        total += 1;
        if (t.categoryId === expected.get(name)) right += 1;
      }
    }
    expect(total).toBe(90);
    const accuracy = right / total;
    console.log(`SC-003 accuracy: ${right}/${total} = ${(accuracy * 100).toFixed(1)}%`);
    expect(accuracy).toBeGreaterThanOrEqual(0.8);
  });
});
