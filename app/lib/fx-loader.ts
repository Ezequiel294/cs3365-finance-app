import type { FxRate } from "@shared/types";
import { api } from "./server-api";

/** The page never waits longer than this for the rate (005 FR-012, research R3). */
const LIMIT_MS = 2000;

/**
 * The latest BCCR buy rate for the Transactions and Settings pages, read on the server through
 * `GET /api/fx/rate` (005 contracts/api.md "Exchange rate"). A failure, or no answer within
 * 2 seconds, is "no rate": the page is shown without the estimate, and nothing else waits.
 */
export async function latestRate(): Promise<FxRate | null> {
  const { client, token } = await api();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, LIMIT_MS);
  });
  const call = client
    .get<{ rate: FxRate | null }>("/api/fx/rate", token, { signal: controller.signal })
    .then((r) => (r.ok ? (r.data?.rate ?? null) : null))
    .catch(() => null);
  try {
    return await Promise.race([call, limit]);
  } finally {
    clearTimeout(timer);
  }
}
