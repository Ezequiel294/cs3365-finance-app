import { describe, expect, it } from "vitest";
import { Normalizer } from "../../../src/categorize/normalizer";

const n = (s: string) => Normalizer.normalize(s);

describe("Normalizer.normalize (research R4, FR-019, S4.8)", () => {
  it("ignores case, padding, and store numbers of up to 5 digits", () => {
    expect(n("AUTOMERCADO ESCAZU 042")).toBe("automercado escazu");
    expect(n("Automercado  Escazu 17")).toBe("automercado escazu");
    expect(n("  AUTOMERCADO ESCAZU 12345 ")).toBe("automercado escazu");
  });

  it("keeps a branch's place name", () => {
    expect(n("AUTOMERCADO CURRIDABAT 11")).toBe("automercado curridabat");
    expect(n("AUTOMERCADO CURRIDABAT 11")).not.toBe(n("AUTOMERCADO ESCAZU 042"));
  });

  it("keeps runs of 6 or more digits, so transfers to different accounts differ", () => {
    expect(n("TEF A : 987654321")).toBe("tef a 987654321");
    expect(n("TEF A : 123456781")).toBe("tef a 123456781");
    expect(n("CD SINPE 213585__")).toBe("cd sinpe 213585");
  });

  it("turns punctuation into spaces", () => {
    expect(n("DTR:inversiones_hapi_VT")).toBe("dtr inversiones hapi vt");
    expect(n("SPOTIFY*P1A2B3")).toBe("spotify pab");
  });

  it("keeps accents", () => {
    expect(n("Café Britt")).toBe("café britt");
    expect(n("CAFÉ BRITT")).toBe("café britt");
  });

  it("gives no key for text with no letters and no long digit run", () => {
    expect(n("")).toBeUndefined();
    expect(n("  ")).toBeUndefined();
    expect(n("042 - 17")).toBeUndefined();
    expect(n("*** __")).toBeUndefined();
  });

  it("is idempotent on its own output", () => {
    for (const s of ["AUTOMERCADO ESCAZU 042", "TEF A : 987654321", "DTR:inversiones_hapi_VT"]) expect(n(n(s)!)).toBe(n(s));
  });
});
