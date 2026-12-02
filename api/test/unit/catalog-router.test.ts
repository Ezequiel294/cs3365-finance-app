import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/handlers/api";
import { AppLogger } from "../../src/logger";
import { CatalogService } from "../../src/services/catalog-service";
import { httpEvent, lambdaContext, parseBody } from "../helpers/events";
import { FakeReference, globalCategories } from "../helpers/fake-reference";
import { TestFactory } from "../helpers/test-factory";

const silent = new AppLogger({ info() {}, warn() {}, error() {}, debug() {} });
let ref: FakeReference;

async function call(options: Parameters<typeof httpEvent>[0]) {
  const app = createApp(new TestFactory({ catalogService: new CatalogService(ref, () => "01NEW") }), silent);
  const result = await app.resolve(httpEvent(options), lambdaContext);
  return { status: result.statusCode, body: parseBody(result) as any };
}

beforeEach(() => {
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
});

describe("Catalog routes (contracts/api.md 'Catalog')", () => {
  it("GET /api/catalog: 200 with categories and tags", async () => {
    const { status, body } = await call({ path: "/api/catalog" });
    expect(status).toBe(200);
    expect(body.categories).toHaveLength(16);
    expect(body.tags).toEqual([]);
  });

  it("POST /api/categories: 201 Category", async () => {
    const { status, body } = await call({ method: "POST", path: "/api/categories", body: { name: " Hobby cooking " } });
    expect(status).toBe(201);
    expect(body).toEqual({ id: "01NEW", name: "Hobby cooking", scope: "user" });
  });

  it("POST /api/tags: 201 Tag", async () => {
    const { status, body } = await call({ method: "POST", path: "/api/tags", body: { name: "University" } });
    expect(status).toBe(201);
    expect(body).toEqual({ id: "01NEW", name: "University", scope: "user" });
  });

  it("400 with fields.name for an empty or too long name", async () => {
    for (const name of ["", "   ", "x".repeat(41)]) {
      const { status, body } = await call({ method: "POST", path: "/api/tags", body: { name } });
      expect(status).toBe(400);
      expect(body.fields).toHaveProperty("name");
    }
  });

  it("409 with fields.name and the exact messages", async () => {
    ref.seedTags("user-1", { id: "t1", name: "University", scope: "user" });
    const tag = await call({ method: "POST", path: "/api/tags", body: { name: "university" } });
    expect(tag.status).toBe(409);
    expect(tag.body).toMatchObject({ code: "CONFLICT", message: "You already have a tag called University.", fields: { name: "You already have a tag called University." } });
    const cat = await call({ method: "POST", path: "/api/categories", body: { name: "Groceries" } });
    expect(cat.status).toBe(409);
    expect(cat.body.fields).toEqual({ name: "You already have a category called Groceries." });
  });

  it("401 without a user", async () => {
    const { status } = await call({ path: "/api/catalog", sub: null });
    expect(status).toBe(401);
  });
});
