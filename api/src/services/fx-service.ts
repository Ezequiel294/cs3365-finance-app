import type { FxRate } from "@shared/types";
import type { Clock } from "../clock";
import type { FxRateProvider } from "../fx/bccr-rate-provider";
import type { FxStore, StoredFxRate } from "../repositories/aggregate-repository";

export interface FxServiceDeps {
  store: FxStore;
  provider: FxRateProvider;
  clock: Clock;
}

/** No new attempt within 10 minutes of a failed one (research R2). */
const PAUSE_MS = 10 * 60_000;
const SOURCE = "BCCR buy rate" as const;

function publicRate(item: StoredFxRate | undefined): FxRate | null {
  if (!item?.rateText || !item.rateDate) return null;
  return { rateText: item.rateText, rateDate: item.rateDate, source: SOURCE, obtainedAt: item.obtainedAt ?? "" };
}

/**
 * The latest BCCR buy rate (class diagram §9; research R2). One shared item, checked against
 * the BCCR at most once a day, the first time a page needs it, and not again within 10 minutes
 * of a failed check. Whether the rate is fresh, aged, or too old is the page's decision.
 */
export class FxService {
  constructor(private readonly deps: FxServiceDeps) {}

  async latest(today: string = this.deps.clock.today()): Promise<FxRate | null> {
    const { store, provider, clock } = this.deps;
    const stored = await store.getFxLatest();
    if (stored?.checkedOn === today && stored.rateText) return publicRate(stored);
    const now = clock.now();
    if (stored?.failedAt && now.getTime() - Date.parse(stored.failedAt) < PAUSE_MS) return publicRate(stored);

    let found: Awaited<ReturnType<FxRateProvider["latest"]>> = null;
    try {
      found = await provider.latest(today);
    } catch {
      found = null;
    }
    if (!found) {
      await store.markFxFailure(now.toISOString());
      return publicRate(stored);
    }
    if (stored?.rateDate && stored.rateText && stored.rateDate > found.rateDate) return publicRate(stored);
    const next: StoredFxRate = { rateText: found.rateText, rateDate: found.rateDate, source: SOURCE, checkedOn: today, obtainedAt: now.toISOString() };
    if (!(await store.putFxLatest(next))) return publicRate(await store.getFxLatest());
    return publicRate(next);
  }
}
