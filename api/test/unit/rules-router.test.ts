import { describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { RuleService } from "../../src/services/rule-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeReference, globalCategories } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });

async function call(path: string, body: unknown) {
  const ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  const ruleService = new RuleService({ rules: ref, catalog: ref, transactions: { fileWaiting: async () => 2 }, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" } });
  const app = createApp(new TestFactory({ ruleService }), silent);
  const result = await app.resolve(httpEvent({ method: "PUT", path, body }), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

describe("PUT /api/rules/{merchantKey} (contracts/api.md 'Rules')", () => {
  it("200 {rule, filed} with a URL-encoded key", async () => {
    const { status, body } = await call(`/api/rules/${encodeURIComponent("automercado escazu")}`, { categoryId: "groceries", tagIds: [] });
    expect(status).toBe(200);
    expect(body).toEqual({ rule: { merchantKey: "automercado escazu", categoryId: "groceries", tagIds: [], updatedAt: "2026-12-01T18:00:00.000Z" }, filed: 2 });
  });

  it("400 for a key not in normalized form", async () => {
    const { status } = await call(`/api/rules/${encodeURIComponent("Automercado 042")}`, { categoryId: "groceries", tagIds: [] });
    expect(status).toBe(400);
  });

  it("400 fields.* for neither category nor kind, unknown ids, or more than 20 tags", async () => {
    const neither = await call("/api/rules/spotify", { tagIds: [] });
    expect(neither.status).toBe(400);
    const unknown = await call("/api/rules/spotify", { categoryId: "nope", tagIds: [] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields).toHaveProperty("categoryId");
    const many = await call("/api/rules/spotify", { categoryId: "groceries", tagIds: Array.from({ length: 21 }, (_, i) => `t${i}`) });
    expect(many.status).toBe(400);
    expect(many.body.fields).toHaveProperty("tagIds");
  });
});
