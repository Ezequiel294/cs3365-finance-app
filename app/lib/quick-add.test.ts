import type { Account } from "@shared/types";
import { describe, expect, it } from "vitest";
import * as quickAdd from "./quick-add";

const { toMinor } = quickAdd;

describe("toMinor (US2/AC4: an empty, zero, or negative amount is refused)", () => {
  it("reads major units into minor units", () => {
    expect(toMinor("5000")).toBe(500000);
    expect(toMinor("12.34")).toBe(1234);
    expect(toMinor(" 7.5 ")).toBe(750);
  });

  it("refuses an empty, zero, or negative amount", () => {
    expect(toMinor("")).toBeNull();
    expect(toMinor("0")).toBeNull();
    expect(toMinor("-50")).toBeNull();
    expect(toMinor("-0.01")).toBeNull();
  });

  it("refuses an amount with other characters instead of dropping them", () => {
    expect(toMinor("5,000")).toBeNull();
    expect(toMinor("12a")).toBeNull();
    expect(toMinor("1.2.3")).toBeNull();
    expect(toMinor("12.345")).toBeNull();
    expect(toMinor("₡500")).toBeNull();
  });
});

describe("pickerAccounts (US1/AC1, FR-006: a new account appears in the picker)", () => {
  const a = { id: "a", name: "A" } as Account;
  const b = { id: "b", name: "B" } as Account;
  const c = { id: "c", name: "C" } as Account;

  it("follows the accounts the page passes in, so an account added elsewhere appears without a reload", () => {
    expect(quickAdd.pickerAccounts([a, b], [])).toEqual([a, b]);
  });

  it("keeps an account added from the entry until the page's list includes it, without listing it twice", () => {
    expect(quickAdd.pickerAccounts([a], [c])).toEqual([a, c]);
    expect(quickAdd.pickerAccounts([a, c], [c])).toEqual([a, c]);
  });
});
