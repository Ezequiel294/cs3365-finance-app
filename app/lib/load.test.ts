import { describe, expect, it } from "vitest";
import { LoadError, loaded } from "./load";

describe("loaded (T161, Constitution III: an API failure shows the error state)", () => {
  it("returns the data of a successful call", () => {
    expect(loaded({ ok: true, status: 200, data: [1] })).toEqual([1]);
  });

  it("throws instead of turning a failure into an empty result", () => {
    expect(() => loaded({ ok: false, status: 500, code: "INTERNAL", message: "Something went wrong. Try again." })).toThrow(LoadError);
    expect(() => loaded({ ok: false, status: 0, code: "NETWORK", message: "unreachable" })).toThrow("unreachable");
  });
});
