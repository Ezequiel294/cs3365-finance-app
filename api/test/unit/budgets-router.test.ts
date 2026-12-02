import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { BudgetService } from "../../src/services/budget-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeReference, globalCategories } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
let ref: FakeReference;
let n = 0;

async function call(options: Parameters<typeof httpEvent>[0]) {
  const budgetService = new BudgetService({ budgets: ref, catalog: ref, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => `01B${++n}` });
  const app = createApp(new TestFactory({ budgetService }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

const body = { name: "University", currency: "USD", limitMinor: 30000, period: "MONTHLY", categoryIds: [], tagIds: ["uni"] };

beforeEach(() => {
  n = 0;
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  ref.seedTags("user-1", { id: "uni", name: "University", scope: "user" });
});

describe("POST /api/budgets (contracts/api.md 'Budgets')", () => {
  it("201 with the budget", async () => {
    const { status, body: b } = await call({ method: "POST", path: "/api/budgets", body });
    expect(status).toBe(201);
    expect(b).toEqual({ id: "01B1", ...body, createdAt: "2026-12-01T18:00:00.000Z", version: 1 });
    expect(b.nameKey).toBeUndefined();
  });

  it("400 fields for the name, limit, currency, and unknown tags", async () => {
    const bad = await call({ method: "POST", path: "/api/budgets", body: { ...body, name: " ", limitMinor: 0, currency: "EUR" } });
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toEqual({ name: "Enter a name of 1 to 40 characters.", limitMinor: "Enter a limit greater than zero.", currency: "Choose colones or dollars." });
    const unknown = await call({ method: "POST", path: "/api/budgets", body: { ...body, tagIds: ["nope"] } });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields).toEqual({ tagIds: "Choose tags from the list." });
  });

  it("409 fields.name when the name is taken, and 409 at 20 budgets", async () => {
    await call({ method: "POST", path: "/api/budgets", body });
    const taken = await call({ method: "POST", path: "/api/budgets", body: { ...body, name: "university" } });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ code: "CONFLICT", message: "You already have a budget called University.", fields: { name: "You already have a budget called University." } });
    for (let i = 0; i < 19; i++) await call({ method: "POST", path: "/api/budgets", body: { ...body, name: `B${i}` } });
    const full = await call({ method: "POST", path: "/api/budgets", body: { ...body, name: "One more" } });
    expect(full.status).toBe(409);
    expect(full.body.message).toBe("You can have up to 20 budgets. Delete one you no longer keep to add another.");
  });
});

describe("PATCH /api/budgets/{id}", () => {
  it("200 with the changed budget", async () => {
    await call({ method: "POST", path: "/api/budgets", body });
    const { status, body: b } = await call({ method: "PATCH", path: "/api/budgets/01B1", body: { name: "Uni", limitMinor: 25000, version: 1 } });
    expect(status).toBe(200);
    expect(b).toMatchObject({ id: "01B1", name: "Uni", limitMinor: 25000, currency: "USD", version: 2 });
  });

  it("400 fields.currency when a currency is sent", async () => {
    await call({ method: "POST", path: "/api/budgets", body });
    const r = await call({ method: "PATCH", path: "/api/budgets/01B1", body: { currency: "CRC", version: 1 } });
    expect(r.status).toBe(400);
    expect(r.body.fields.currency).toBe("A budget's currency can't be changed.");
  });

  it("404 for a missing budget and 409 for a stale version", async () => {
    expect((await call({ method: "PATCH", path: "/api/budgets/nope", body: { limitMinor: 1, version: 1 } })).status).toBe(404);
    await call({ method: "POST", path: "/api/budgets", body });
    const stale = await call({ method: "PATCH", path: "/api/budgets/01B1", body: { limitMinor: 1, version: 3 } });
    expect(stale.status).toBe(409);
    expect(stale.body.message).toBe("This budget changed since you opened it. Reload and try again.");
  });
});

describe("DELETE /api/budgets/{id}?version=n (contracts/api.md 'Budgets')", () => {
  it("204, then 404; 409 for a stale version; 400 without a version", async () => {
    await call({ method: "POST", path: "/api/budgets", body });
    const stale = await call({ method: "DELETE", path: "/api/budgets/01B1", query: { version: "2" } });
    expect(stale.status).toBe(409);
    expect(stale.body.message).toBe("This budget changed since you opened it. Reload and try again.");
    expect((await call({ method: "DELETE", path: "/api/budgets/01B1" })).status).toBe(400);
    const ok = await call({ method: "DELETE", path: "/api/budgets/01B1", query: { version: "1" } });
    expect(ok.status).toBe(204);
    expect((await call({ method: "DELETE", path: "/api/budgets/01B1", query: { version: "1" } })).status).toBe(404);
  });
});
