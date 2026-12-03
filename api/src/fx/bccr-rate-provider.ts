import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { parseRate } from "@shared/fx";
import { logger as defaultLogger, type AppLogger } from "../logger";

/** A rate the BCCR published: its decimal text and the date it applies to. */
export interface ProvidedRate {
  rateText: string;
  rateDate: string;
}

/** Where the latest rate comes from (class diagram §9); `null` means no rate. */
export interface FxRateProvider {
  latest(today: string): Promise<ProvidedRate | null>;
}

/** Reads Parameter Store values by name, decrypted (005 research R10). */
export interface ParameterReader {
  get(names: string[]): Promise<Record<string, string>>;
}

/** One GetParameters call with decryption; a missing parameter is an error. */
export function ssmParameterReader(client: SSMClient = new SSMClient({})): ParameterReader {
  return {
    async get(names: string[]) {
      const out = await client.send(new GetParametersCommand({ Names: names, WithDecryption: true }));
      const values: Record<string, string> = {};
      for (const p of out.Parameters ?? []) if (p.Name && p.Value !== undefined) values[p.Name] = p.Value;
      const missing = names.filter((n) => values[n] === undefined);
      if (missing.length) throw new Error(`Missing parameters: ${missing.length}`);
      return values;
    },
  };
}

export interface BccrRateProviderDeps {
  fetch?: typeof fetch;
  parameters: ParameterReader;
  /** `BCCR_PARAMETER_PATH`, e.g. `/FinanceApp/bccr`. */
  path: string;
  /** `BCCR_INDICATOR`, the buy rate `317` (research R1). */
  indicator: string;
  logger?: AppLogger;
  timeoutMs?: number;
}

const DAY_MS = 86_400_000;

/** yyyy-mm-dd → yyyy/mm/dd, the form the BCCR's series query takes. */
const slashed = (iso: string) => iso.replaceAll("-", "/");

function daysBefore(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * A signal that aborts after `ms`, like `AbortSignal.timeout(ms)` (research R3) but on the
 * timers the tests can control; the timer is cleared once the request settles.
 */
function deadline(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(Object.assign(new Error("The BCCR did not answer in time"), { name: "TimeoutError" })), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

/** `promise`, or a rejection as soon as `signal` aborts (a read that never answers stops waiting). */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

/**
 * `datos[0].series` → the entry with the latest `fecha` on or before today whose value is a
 * positive number (research R2). The value's text is read from the JSON source text, so binary
 * floating point never touches it (research R4); a string value is used as it is.
 */
export function parseSeries(text: string, today: string): ProvidedRate | null {
  let body: unknown;
  try {
    body = JSON.parse(text, function (key, value, context?: { source?: string }) {
      if (key !== "valorDatoPorPeriodo") return value;
      if (typeof value === "string") return value.trim();
      if (typeof value === "number") {
        if (typeof context?.source !== "string") throw new Error("JSON source text is not available");
        return context.source;
      }
      return undefined;
    });
  } catch {
    return null;
  }
  const series = (body as { datos?: { series?: unknown }[] })?.datos?.[0]?.series;
  if (!Array.isArray(series)) return null;
  let best: ProvidedRate | null = null;
  for (const entry of series as { fecha?: unknown; valorDatoPorPeriodo?: unknown }[]) {
    const date = typeof entry?.fecha === "string" ? entry.fecha.slice(0, 10) : "";
    const value = entry?.valorDatoPorPeriodo;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || typeof value !== "string") continue;
    try {
      parseRate(value);
    } catch {
      continue;
    }
    if (!best || date > best.rateDate) best = { rateText: value, rateDate: date };
  }
  return best;
}

/**
 * The BCCR's reference buy rate (class diagram §9; research R1, R3, R10). The endpoint and
 * token are read from Parameter Store once per instance; each check is one request for
 * `today − 7` to `today`, and the read and the request share one 1.5-second limit. The token and the Authorization header are
 * never logged: a check logs its status, its duration, and the rate's date only.
 */
export class BccrRateProvider implements FxRateProvider {
  private params?: Promise<{ endpoint: string; token: string }>;
  private paramsRead = false;
  private readonly fetchImpl: typeof fetch;
  private readonly logger: AppLogger;
  private readonly timeoutMs: number;

  constructor(private readonly deps: BccrRateProviderDeps) {
    this.fetchImpl = deps.fetch ?? fetch;
    this.logger = deps.logger ?? defaultLogger;
    this.timeoutMs = deps.timeoutMs ?? 1500;
  }

  private parameters(): Promise<{ endpoint: string; token: string }> {
    const names = { endpoint: `${this.deps.path}/endpoint`, token: `${this.deps.path}/token` };
    this.params ??= this.deps.parameters.get([names.endpoint, names.token]).then(
      (v) => {
        this.paramsRead = true;
        return { endpoint: v[names.endpoint].replace(/\/+$/, ""), token: v[names.token] };
      },
      (e) => {
        this.params = undefined;
        throw e;
      },
    );
    return this.params;
  }

  async latest(today: string): Promise<ProvidedRate | null> {
    const started = Date.now();
    let status = 0;
    let rate: ProvidedRate | null = null;
    // One limit for the Parameter Store read and the request together (FR-012; convergence T049).
    const limit = deadline(this.timeoutMs);
    try {
      const { endpoint, token } = await abortable(this.parameters(), limit.signal);
      const query = new URLSearchParams({ fechaInicio: slashed(daysBefore(today, 7)), fechaFin: slashed(today), idioma: "ES" });
      const url = `${endpoint}/${encodeURIComponent(this.deps.indicator)}/series?${query}`;
      const res = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, accept: "application/json" }, signal: limit.signal });
      status = res.status;
      if (res.status === 200) rate = parseSeries(await abortable(res.text(), limit.signal), today);
    } catch {
      rate = null;
      // A read cut off by the limit is started again by the next check.
      if (!this.paramsRead) this.params = undefined;
    } finally {
      limit.clear();
    }
    this.logger.info("bccr rate check", { status, durationMs: Date.now() - started, rateDate: rate?.rateDate ?? null });
    return rate;
  }
}
