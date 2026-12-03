import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BccrRateProvider, ssmParameterReader } from "../../../src/fx/bccr-rate-provider";
import { AppLogger } from "../../../src/logger";

// 005 T015: the BCCR client with canned HTTP responses only (research R1, R3, R4, R10, R11).
const TOKEN = "tok-very-secret-123";
const ENDPOINT = "https://apim.example/SDDE/api/Indicadores/indicadoresEconomicos";
const lines: string[] = [];
const logger = new AppLogger({
  info: (m, ...e) => lines.push(JSON.stringify([m, ...e])),
  warn: (m, ...e) => lines.push(JSON.stringify([m, ...e])),
  error: (m, ...e) => lines.push(JSON.stringify([m, ...e])),
  debug: (m, ...e) => lines.push(JSON.stringify([m, ...e])),
});

/** The service's JSON, written as text so a value keeps the digits it was published with. */
const body = (series: string) => `{"estado":true,"mensaje":"Consulta exitosa","datos":[{"codigoIndicador":"317","nombreIndicador":"Tipo cambio compra","series":[${series}]}]}`;
const entry = (fecha: string, value: string) => `{"fecha":"${fecha}","valorDatoPorPeriodo":${value}}`;

let requests: { url: string; init: RequestInit }[];
let reads: string[][];
function provider(respond: (url: string, init: RequestInit) => Promise<Response>) {
  return new BccrRateProvider({
    fetch: (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return respond(url, init);
    }) as unknown as typeof fetch,
    parameters: {
      async get(names: string[]) {
        reads.push(names);
        return { [`/FinanceApp/bccr/endpoint`]: ENDPOINT, [`/FinanceApp/bccr/token`]: TOKEN };
      },
    },
    path: "/FinanceApp/bccr",
    indicator: "317",
    logger,
  });
}
const ok = (text: string) => async () => new Response(text, { status: 200, headers: { "content-type": "application/json" } });

beforeEach(() => {
  requests = [];
  reads = [];
  lines.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("BccrRateProvider.latest (research R1, R2, R4)", () => {
  it("asks for today − 7 to today in one request, with yyyy/mm/dd dates built by URLSearchParams", async () => {
    await provider(ok(body(entry("2026-12-02", "510.95")))).latest("2026-12-02");
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(`${ENDPOINT}/317/series?${new URLSearchParams({ fechaInicio: "2026/11/25", fechaFin: "2026/12/02", idioma: "ES" })}`);
    expect(requests[0].url).toContain("fechaInicio=2026%2F11%2F25&fechaFin=2026%2F12%2F02&idioma=ES");
  });

  it("sends the bearer token, and no log line holds it or the header", async () => {
    await provider(ok(body(entry("2026-12-02", "510.95")))).latest("2026-12-02");
    expect(new Headers(requests[0].init.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).not.toContain(TOKEN);
      expect(l.toLowerCase()).not.toContain("bearer");
      expect(l.toLowerCase()).not.toContain("authorization");
    }
  });

  it("logs only the status, the duration, and the rate's date", async () => {
    await provider(ok(body(entry("2026-12-02", "510.95")))).latest("2026-12-02");
    const attrs = JSON.parse(lines[0])[1];
    expect(Object.keys(attrs).sort()).toEqual(["durationMs", "rateDate", "status"]);
    expect(attrs).toMatchObject({ status: 200, rateDate: "2026-12-02" });
  });

  it("takes the latest entry on or before today with a positive value, with its own date", async () => {
    const series = [entry("2026-11-28", "509.10"), entry("2026-12-01", "510.95"), entry("2026-12-02", "0"), entry("2026-12-03", "511.00")].join(",");
    expect(await provider(ok(body(series))).latest("2026-12-02")).toEqual({ rateText: "510.95", rateDate: "2026-12-01" });
  });

  it("reads a Friday rate on Sunday", async () => {
    const series = [entry("2026-11-26", "508.00"), entry("2026-11-27", "508.20")].join(",");
    expect(await provider(ok(body(series))).latest("2026-11-29")).toEqual({ rateText: "508.20", rateDate: "2026-11-27" });
  });

  it("keeps the rate's published digits from the response's source text (fails if context.source is unavailable)", async () => {
    const r = await provider(ok(body(entry("2026-12-02", "503.123456789012345678")))).latest("2026-12-02");
    expect(r?.rateText).toBe("503.123456789012345678");
    const trailing = await provider(ok(body(entry("2026-12-02", "440.510000")))).latest("2026-12-02");
    expect(trailing?.rateText).toBe("440.510000");
  });

  it("uses a value sent as a JSON string as it is", async () => {
    expect(await provider(ok(body(entry("2026-12-02", '"510.95"')))).latest("2026-12-02")).toEqual({ rateText: "510.95", rateDate: "2026-12-02" });
  });

  it("accepts a date sent with a time", async () => {
    expect(await provider(ok(body(entry("2026-12-02T00:00:00", "510.95")))).latest("2026-12-02")).toEqual({ rateText: "510.95", rateDate: "2026-12-02" });
  });

  it.each([
    ["an empty series", ok(body(""))],
    ["a non-200 status", async () => new Response(body(entry("2026-12-02", "510.95")), { status: 401 })],
    ["a malformed body", ok("<html>maintenance</html>")],
    ["a body without datos", ok('{"estado":false,"mensaje":"error"}')],
    ["only non-positive values", ok(body([entry("2026-12-01", "0"), entry("2026-12-02", "-3.5")].join(",")))],
    ["a value that is not a number", ok(body(entry("2026-12-02", '"n/d"')))],
    ["a network error", async () => { throw new TypeError("fetch failed"); }],
  ])("returns no rate for %s", async (_label, respond) => {
    expect(await provider(respond as never).latest("2026-12-02")).toBeNull();
  });

  it("gives up and returns no rate when the BCCR has not answered after 1.5 s", async () => {
    vi.useFakeTimers();
    const p = provider((_url, init) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    }));
    let settled: unknown = "pending";
    const pending = p.latest("2026-12-02").then((r) => (settled = r));
    await vi.advanceTimersByTimeAsync(1499);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBeNull();
    for (const l of lines) expect(l).not.toContain(TOKEN);
  });

  it("counts the Parameter Store read inside the same 1.5 s limit (T049, FR-012)", async () => {
    vi.useFakeTimers();
    const p = new BccrRateProvider({
      fetch: (async () => new Response(body(entry("2026-12-02", "510.95")))) as unknown as typeof fetch,
      parameters: { get: () => new Promise<Record<string, string>>(() => {}) },
      path: "/FinanceApp/bccr",
      indicator: "317",
      logger,
    });
    let settled: unknown = "pending";
    const pending = p.latest("2026-12-02").then((r) => (settled = r));
    await vi.advanceTimersByTimeAsync(1499);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toBeNull();
  });

  it("gives the read and the request 1.5 s together, not 1.5 s each", async () => {
    vi.useFakeTimers();
    const p = new BccrRateProvider({
      fetch: ((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))) as unknown as typeof fetch,
      parameters: { get: () => new Promise((resolve) => setTimeout(() => resolve({ "/FinanceApp/bccr/endpoint": ENDPOINT, "/FinanceApp/bccr/token": TOKEN }), 1000)) },
      path: "/FinanceApp/bccr",
      indicator: "317",
      logger,
    });
    let settled: unknown = "pending";
    const pending = p.latest("2026-12-02").then((r) => (settled = r));
    await vi.advanceTimersByTimeAsync(1500);
    await pending;
    expect(settled).toBeNull();
  });

  it("reads the endpoint and token once per instance, and never the indicator parameter", async () => {
    const p = provider(ok(body(entry("2026-12-02", "510.95"))));
    await p.latest("2026-12-02");
    await p.latest("2026-12-03");
    expect(reads).toEqual([["/FinanceApp/bccr/endpoint", "/FinanceApp/bccr/token"]]);
    expect(requests).toHaveLength(2);
  });
});

describe("ssmParameterReader (research R10)", () => {
  const ssm = mockClient(SSMClient);
  afterEach(() => ssm.reset());

  it("reads the names in one GetParameters call with decryption", async () => {
    ssm.on(GetParametersCommand).resolves({ Parameters: [{ Name: "/FinanceApp/bccr/endpoint", Value: ENDPOINT }, { Name: "/FinanceApp/bccr/token", Value: TOKEN }], InvalidParameters: [] });
    const values = await ssmParameterReader(new SSMClient({ region: "us-east-2" })).get(["/FinanceApp/bccr/endpoint", "/FinanceApp/bccr/token"]);
    expect(values).toEqual({ "/FinanceApp/bccr/endpoint": ENDPOINT, "/FinanceApp/bccr/token": TOKEN });
    const calls = ssm.commandCalls(GetParametersCommand);
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0].input).toEqual({ Names: ["/FinanceApp/bccr/endpoint", "/FinanceApp/bccr/token"], WithDecryption: true });
  });

  it("fails when a parameter is missing", async () => {
    ssm.on(GetParametersCommand).resolves({ Parameters: [{ Name: "/FinanceApp/bccr/endpoint", Value: ENDPOINT }], InvalidParameters: ["/FinanceApp/bccr/token"] });
    await expect(ssmParameterReader(new SSMClient({ region: "us-east-2" })).get(["/FinanceApp/bccr/endpoint", "/FinanceApp/bccr/token"])).rejects.toThrow();
  });
});
