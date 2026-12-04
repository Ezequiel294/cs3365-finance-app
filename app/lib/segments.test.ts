import { describe, expect, it } from "vitest";
import { segments } from "./segments";

// 007 T044: the parts of a SegmentedBar (class diagram §2b SegmentedBar).
const part = (key: string, value: number) => ({ key, label: key, value });

describe("segments", () => {
  it("drops zero parts and sorts the rest by value", () => {
    expect(segments([part("a", 1), part("b", 0), part("c", 5)])).toEqual({ parts: [part("c", 5), part("a", 1)], drawn: true });
  });

  it("keeps at most six parts, the smallest folded into Other", () => {
    const r = segments([1, 2, 3, 4, 5, 6, 7].map((v) => part(`p${v}`, v)));
    expect(r.parts.map((p) => p.key)).toEqual(["p7", "p6", "p5", "p4", "p3", "other"]);
    expect(r.parts.at(-1)).toEqual({ key: "other", label: "Other", value: 3 });
    expect(segments([1, 2, 3, 4, 5, 6].map((v) => part(`p${v}`, v))).parts).toHaveLength(6);
  });

  it("is drawn only with two parts above zero", () => {
    expect(segments([part("a", 5), part("b", 0)]).drawn).toBe(false);
    expect(segments([]).drawn).toBe(false);
    expect(segments([part("a", 5), part("b", 1)]).drawn).toBe(true);
  });
});
