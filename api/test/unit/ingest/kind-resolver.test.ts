import { describe, expect, it } from "vitest";
import { BAC_KIND_RULES } from "../../../src/ingest/templates/bac-transacciones-mes";
import { KindResolver } from "../../../src/ingest/kind-resolver";

const ownIbans = ["CR00010200000123456781", "CR00010200001234567890"];
const holder = "ANA MARIA PRUEBA SOLANO";

function kind(direction: "out" | "in", description: string) {
  return KindResolver.resolve({ direction, merchantRaw: description }, BAC_KIND_RULES, ownIbans, holder);
}

describe("KindResolver (bank-formats.md §4)", () => {
  it("TEF to a registered account is a transfer", () => {
    expect(kind("out", "TEF A : 123456781")).toBe("transfer");
  });

  it("TEF to someone else is a payment sent", () => {
    expect(kind("out", "TEF A : 987654321")).toBe("payment_sent");
  });

  it("SINPE MOVIL out is sinpe_sent", () => {
    expect(kind("out", "SINPE MOVIL Gasolina_______")).toBe("sinpe_sent");
  });

  it("DTR: out is a payment sent", () => {
    expect(kind("out", "DTR:inversiones_hapi_VT")).toBe("payment_sent");
  });

  it("DTR/CD SINPE from the holder is a transfer, otherwise sinpe_received", () => {
    expect(kind("in", "DTR SINPE ANA_MARIA_PRUEBA_SOL")).toBe("transfer");
    expect(kind("in", "CD SINPE 213585__")).toBe("sinpe_received");
  });

  it("INTERESES in is income", () => {
    expect(kind("in", "INTERESES")).toBe("income");
  });

  it("an unmatched description defaults by direction", () => {
    expect(kind("out", "Pago Liberty Móvil (Movistar 8")).toBe("purchase");
    expect(kind("in", "Algo nuevo")).toBe("income");
  });
});
