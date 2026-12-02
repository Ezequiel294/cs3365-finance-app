import { describe, expect, it } from "vitest";
import { NewCatalogEntry } from "./catalog";
import { fieldErrors } from "./errors";

function errorsOf(input: unknown) {
  const r = NewCatalogEntry.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
}

describe("NewCatalogEntry (data-model.md Category.name, Tag.name; S1.5)", () => {
  it("trims the name", () => {
    expect(NewCatalogEntry.parse({ name: "  University " })).toEqual({ name: "University" });
  });

  it("accepts 1 to 40 characters", () => {
    expect(NewCatalogEntry.safeParse({ name: "a" }).success).toBe(true);
    expect(NewCatalogEntry.safeParse({ name: "x".repeat(40) }).success).toBe(true);
  });

  it("refuses an empty name, or one that is empty after trimming, on the name field", () => {
    expect(errorsOf({ name: "" })).toHaveProperty("name");
    expect(errorsOf({ name: "   " })).toHaveProperty("name");
    expect(errorsOf({})).toHaveProperty("name");
  });

  it("refuses 41 characters", () => {
    expect(errorsOf({ name: "x".repeat(41) })).toHaveProperty("name");
  });
});
