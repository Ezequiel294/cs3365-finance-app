import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { SettingsService } from "../../src/services/settings-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeAggregates } from "../helpers/fake-aggregates";
import { account, FakeReference } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
const ref = new FakeReference();
const aggs = new FakeAggregates();
async function call(options: Parameters<typeof httpEvent>[0]) {
  const app = createApp(new TestFactory({ settingsService: new SettingsService({ settings: ref, accounts: ref, counts: aggs }) }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("/api/settings (contracts/api.md 'Settings')", () => {
  it("GET 200 {weekStart: MONDAY, combinedCurrency: CRC} when never saved", async () => {
    expect(await call({ path: "/api/settings", sub: "fresh" })).toEqual({ status: 200, body: { weekStart: "MONDAY", combinedCurrency: "CRC", currencies: [] } });
  });

  it("PUT 200 with the saved settings, read back by GET", async () => {
    expect(await call({ method: "PUT", path: "/api/settings", body: { weekStart: "SUNDAY" } })).toEqual({ status: 200, body: { weekStart: "SUNDAY", combinedCurrency: "CRC", currencies: [] } });
    expect((await call({ path: "/api/settings" })).body).toMatchObject({ weekStart: "SUNDAY" });
  });

  it("PUT 400 fields.weekStart for a value that is not a day name, and refuses a timeZone key", async () => {
    const bad = await call({ method: "PUT", path: "/api/settings", body: { weekStart: "FUNDAY" } });
    expect(bad.status).toBe(400);
    expect(bad.body.fields.weekStart).toBe("Choose a day of the week.");
    const tz = await call({ method: "PUT", path: "/api/settings", body: { weekStart: "MONDAY", timeZone: "America/New_York" } });
    expect(tz.status).toBe(400);
  });
});

// 005 T020: SettingsView and SettingsChanges (005 contracts/api.md "Settings").
describe("/api/settings with the combined currency (005)", () => {
  it("PUT {combinedCurrency} alone keeps the week start, and GET returns currencies", async () => {
    ref.seed("u-005", account({ id: "crc", currency: "CRC" }), account({ id: "usd", currency: "USD" }));
    await call({ method: "PUT", path: "/api/settings", sub: "u-005", body: { weekStart: "FRIDAY" } });
    expect(await call({ method: "PUT", path: "/api/settings", sub: "u-005", body: { combinedCurrency: "USD" } })).toEqual({ status: 200, body: { weekStart: "FRIDAY", combinedCurrency: "USD", currencies: ["CRC", "USD"] } });
    expect((await call({ path: "/api/settings", sub: "u-005" })).body).toEqual({ weekStart: "FRIDAY", combinedCurrency: "USD", currencies: ["CRC", "USD"] });
  });

  it("PUT 400 for an empty body, an unknown currency (fields.combinedCurrency), or an unknown field", async () => {
    expect((await call({ method: "PUT", path: "/api/settings", sub: "u-005", body: {} })).status).toBe(400);
    const eur = await call({ method: "PUT", path: "/api/settings", sub: "u-005", body: { combinedCurrency: "EUR" } });
    expect(eur.status).toBe(400);
    expect(eur.body.fields.combinedCurrency).toBe("Choose Colones or Dollars.");
    expect((await call({ method: "PUT", path: "/api/settings", sub: "u-005", body: { combinedCurrency: "USD", baseCurrency: "USD" } })).status).toBe(400);
  });
});
