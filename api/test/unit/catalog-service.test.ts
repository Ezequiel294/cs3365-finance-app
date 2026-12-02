import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../../src/errors";
import { CatalogService } from "../../src/services/catalog-service";
import { FakeReference, globalCategories } from "../helpers/fake-reference";

const USER = "user-1";
const OTHER = "user-2";
let ref: FakeReference;
let service: CatalogService;

beforeEach(() => {
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  let n = 0;
  service = new CatalogService(ref, () => `01ID${++n}`);
});

describe("CatalogService.list (FR-004)", () => {
  it("returns the global categories then the user's own, each sorted by name, and the user's tags", async () => {
    ref.seedCategories(USER, { id: "c2", name: "Zumba", scope: "user" }, { id: "c1", name: "Ahorro", scope: "user" });
    ref.seedTags(USER, { id: "t2", name: "University", scope: "user" }, { id: "t1", name: "Casa", scope: "user" });
    const catalog = await service.list(USER);
    const names = catalog.categories.map((c) => c.name);
    expect(names.slice(0, 16)).toEqual([...names.slice(0, 16)].sort((a, b) => a.localeCompare(b, "es")));
    expect(catalog.categories.slice(0, 16).every((c) => c.scope === "global")).toBe(true);
    expect(names.slice(16)).toEqual(["Ahorro", "Zumba"]);
    expect(catalog.tags.map((t) => t.name)).toEqual(["Casa", "University"]);
  });

  it("gives a new user the sixteen built-in categories and no tags (S1.1)", async () => {
    const catalog = await service.list(USER);
    expect(catalog.categories).toHaveLength(16);
    expect(catalog.tags).toEqual([]);
  });

  it("never lists a second user's categories or tags (S1.6, FR-025)", async () => {
    await service.createCategory(OTHER, "Hobby cooking");
    await service.createTag(OTHER, "University");
    const catalog = await service.list(USER);
    expect(catalog.categories.map((c) => c.name)).not.toContain("Hobby cooking");
    expect(catalog.tags).toEqual([]);
  });
});

describe("CatalogService.createCategory and createTag (S1.2–S1.4, FR-003)", () => {
  it("gives a new entry a ULID and scope user", async () => {
    const c = await service.createCategory(USER, "Hobby cooking");
    expect(c).toEqual({ id: "01ID1", name: "Hobby cooking", scope: "user" });
    const t = await service.createTag(USER, "University");
    expect(t).toEqual({ id: "01ID2", name: "University", scope: "user" });
    expect((await service.list(USER)).tags).toEqual([t]);
  });

  it("refuses a tag named like one of the user's, ignoring case and surrounding spaces, naming it", async () => {
    await service.createTag(USER, "University");
    for (const name of ["university", " University "]) {
      const e = await service.createTag(USER, name).catch((x) => x);
      expect(e).toBeInstanceOf(ConflictError);
      expect(e.message).toBe("You already have a tag called University.");
      expect(e.extra).toEqual({ fields: { name: "You already have a tag called University." } });
    }
  });

  it("refuses a category named like a built-in one", async () => {
    const e = await service.createCategory(USER, " groceries").catch((x) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect(e.message).toBe("You already have a category called Groceries.");
  });

  it("refuses a category named like one of the user's own", async () => {
    await service.createCategory(USER, "Hobby cooking");
    const e = await service.createCategory(USER, "HOBBY COOKING").catch((x) => x);
    expect(e.message).toBe("You already have a category called Hobby cooking.");
  });

  it("lets another user reuse a name", async () => {
    await service.createTag(OTHER, "University");
    await expect(service.createTag(USER, "University")).resolves.toMatchObject({ name: "University" });
  });
});
