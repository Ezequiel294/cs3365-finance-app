import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../../src/errors";
import { BudgetService } from "../../src/services/budget-service";
import { budget, FakeReference, globalCategories } from "../helpers/fake-reference";

const USER = "user-1";
const OTHER = "user-2";
let ref: FakeReference;
let service: BudgetService;
const input = { name: "University", currency: "USD" as const, limitMinor: 30000, period: "MONTHLY" as const, categoryIds: [], tagIds: ["uni"] };

beforeEach(() => {
  ref = new FakeReference();
  ref.seedGlobal(...globalCategories());
  ref.seedTags(USER, { id: "uni", name: "University", scope: "user" }, { id: "hobby", name: "Hobby", scope: "user" });
  ref.seedTags(OTHER, { id: "secret", name: "Secret", scope: "user" });
  ref.seedCategories(OTHER, { id: "their-cat", name: "Theirs", scope: "user" });
  let n = 0;
  service = new BudgetService({ budgets: ref, catalog: ref, clock: { now: () => new Date("2026-12-01T18:00:00Z"), today: () => "2026-12-01" }, newId: () => `01BUDGET${++n}` });
});

describe("BudgetService.create (03-S02; research R1, R4)", () => {
  it("stores a ULID, nameKey, createdAt, and version 1 with the currency and filters", async () => {
    const b = await service.create(USER, input);
    expect(b).toEqual({ id: "01BUDGET1", ...input, createdAt: "2026-12-01T18:00:00.000Z", version: 1 });
    const stored = ref.storedBudget(USER, "01BUDGET1");
    expect(stored).toMatchObject({ nameKey: "university", currency: "USD", version: 1 });
  });

  it("refuses a name equal to another budget's ignoring case and spaces, naming it (S1.15)", async () => {
    await service.create(USER, { ...input, name: "Groceries" });
    const err = await service.create(USER, { ...input, name: " groceries " }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("You already have a budget called Groceries.");
    expect(err.extra).toEqual({ fields: { name: "You already have a budget called Groceries." } });
    expect(await ref.listBudgets(USER)).toHaveLength(1);
  });

  it("refuses a 21st budget with the limit message and creates nothing (S1.16)", async () => {
    for (let i = 0; i < 20; i++) ref.seedBudgets(USER, budget({ id: `b${i}`, name: `B${i}` }));
    const err = await service.create(USER, input).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("You can have up to 20 budgets. Delete one you no longer keep to add another.");
    expect(await ref.listBudgets(USER)).toHaveLength(20);
  });

  it("refuses unknown or another user's categories or tags (S1.9, FR-007)", async () => {
    const tags = await service.create(USER, { ...input, tagIds: ["secret"] }).catch((e) => e);
    expect(tags).toBeInstanceOf(ValidationError);
    expect(tags.fields).toEqual({ tagIds: "Choose tags from the list." });
    const cats = await service.create(USER, { ...input, categoryIds: ["their-cat"] }).catch((e) => e);
    expect(cats).toBeInstanceOf(ValidationError);
    expect(cats.fields).toEqual({ categoryIds: "Choose categories from the list." });
    expect(await ref.listBudgets(USER)).toEqual([]);
  });

  it("accepts built-in categories and the user's own tags", async () => {
    const b = await service.create(USER, { ...input, categoryIds: ["groceries", "education"], tagIds: ["uni", "hobby"] });
    expect(b.categoryIds).toEqual(["groceries", "education"]);
  });
});

describe("BudgetService.update (S1.10, FR-006)", () => {
  beforeEach(async () => {
    await service.create(USER, input);
  });

  it("changes the name, limit, categories, and tags with the version condition", async () => {
    const b = await service.update(USER, "01BUDGET1", { name: "Uni", limitMinor: 25000, categoryIds: ["education"], tagIds: ["hobby"], version: 1 });
    expect(b).toMatchObject({ name: "Uni", limitMinor: 25000, categoryIds: ["education"], tagIds: ["hobby"], currency: "USD", version: 2 });
    expect(ref.storedBudget(USER, "01BUDGET1")).toMatchObject({ name: "Uni", nameKey: "uni", version: 2 });
  });

  it("keeps its own name when renamed with a different case, and refuses another budget's name", async () => {
    await service.create(USER, { ...input, name: "Hobby", tagIds: ["hobby"] });
    await expect(service.update(USER, "01BUDGET1", { name: "UNIVERSITY", version: 1 })).resolves.toMatchObject({ name: "UNIVERSITY" });
    const err = await service.update(USER, "01BUDGET1", { name: "hobby", version: 2 }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("You already have a budget called Hobby.");
  });

  it("answers a stale version with ConflictError and no retry", async () => {
    const err = await service.update(USER, "01BUDGET1", { limitMinor: 1, version: 7 }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("This budget changed since you opened it. Reload and try again.");
    expect(ref.budgetWrites.filter((w) => w.startsWith("update"))).toEqual([]);
  });

  it("answers a version that changes during the write with ConflictError", async () => {
    const real = ref.updateBudget.bind(ref);
    ref.updateBudget = async (u, b) => real(u, b, 99);
    const err = await service.update(USER, "01BUDGET1", { limitMinor: 1, version: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("This budget changed since you opened it. Reload and try again.");
  });

  it("answers a missing budget with NotFoundError", async () => {
    await expect(service.update(USER, "nope", { limitMinor: 1, version: 1 })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses unknown tags on an edit", async () => {
    await expect(service.update(USER, "01BUDGET1", { tagIds: ["secret"], version: 1 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("never changes the currency", async () => {
    const b = await service.update(USER, "01BUDGET1", { ...({ currency: "CRC" } as object), limitMinor: 100, version: 1 } as never);
    expect(b.currency).toBe("USD");
  });
});

describe("user isolation (FR-027)", () => {
  it("never lists or changes a second user's budgets", async () => {
    await service.create(USER, input);
    expect(await ref.listBudgets(OTHER)).toEqual([]);
    await expect(service.update(OTHER, "01BUDGET1", { limitMinor: 1, version: 1 })).rejects.toBeInstanceOf(NotFoundError);
    expect(await ref.getBudget(USER, "01BUDGET1")).toMatchObject({ limitMinor: 30000 });
  });
});

describe("BudgetService.delete (03-S15; research R8)", () => {
  it("deletes only the BUDGET# item with the version condition (S4.2, FR-025, SC-007)", async () => {
    await service.create(USER, input);
    await service.create(USER, { ...input, name: "Hobby", tagIds: ["hobby"] });
    const tagsBefore = await ref.listTags(USER);
    const catsBefore = await ref.listCategories(USER);
    ref.budgetWrites.length = 0;
    await service.delete(USER, "01BUDGET1", 1);
    expect(await ref.getBudget(USER, "01BUDGET1")).toBeUndefined();
    expect((await ref.listBudgets(USER)).map((b) => b.name)).toEqual(["Hobby"]);
    expect(ref.budgetWrites).toEqual(["delete 01BUDGET1"]);
    expect(await ref.listTags(USER)).toEqual(tagsBefore);
    expect(await ref.listCategories(USER)).toEqual(catsBefore);
  });

  it("answers a stale version with ConflictError and keeps the budget (S4.3, FR-026)", async () => {
    await service.create(USER, input);
    await service.update(USER, "01BUDGET1", { limitMinor: 100, version: 1 });
    const err = await service.delete(USER, "01BUDGET1", 1).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect(err.message).toBe("This budget changed since you opened it. Reload and try again.");
    expect(await ref.getBudget(USER, "01BUDGET1")).toBeDefined();
  });

  it("answers a missing or another user's budget with NotFoundError", async () => {
    await service.create(USER, input);
    await expect(service.delete(USER, "nope", 1)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.delete(OTHER, "01BUDGET1", 1)).rejects.toBeInstanceOf(NotFoundError);
    expect(await ref.getBudget(USER, "01BUDGET1")).toBeDefined();
  });
});
