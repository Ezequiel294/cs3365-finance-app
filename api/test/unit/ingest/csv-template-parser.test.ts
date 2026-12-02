import { describe, expect, it } from "vitest";
import { CsvTemplateParser } from "../../../src/ingest/csv-template-parser";
import { bacTransaccionesMes } from "../../../src/ingest/templates/bac-transacciones-mes";
import { bnConsultaSaldos } from "../../../src/ingest/templates/bn-consulta-saldos";
import type { Account } from "@shared/types";

const bnAccount: Account = { id: "bn-usd", name: "BN dólares", bank: "BN", currency: "USD", cardLast4s: [], transactionCount: 0, version: 1 };

describe("CsvTemplateParser — BN table", () => {
  const lines = [
    "oficina;fechaMovimiento;numeroDocumento;debito;credito;descripcion;",
    "0;20/10/2026;85365331;1,000.00;;ABOGADO/ANA MARIA PRUEBA SOL;",
    "228;12/10/2026;10602201;;305.00;INVERSIONES HAPI VT/ANA MARIA PRUEBA SOL;",
    ";;TOTAL;1,304.65;1,305.00;;",
  ];

  it("skips the total row and keeps the data rows with their line numbers", () => {
    const data = CsvTemplateParser.extract(lines, bnConsultaSaldos);
    expect(data.rows).toHaveLength(2);
    expect(data.rows[0].line).toBe(2);
    expect(data.checksum).toEqual({ expectedOutMinor: 130465, expectedInMinor: 130500 });
  });

  it("takes the merchant up to the last slash", () => {
    const data = CsvTemplateParser.extract(lines, bnConsultaSaldos);
    const parsed = CsvTemplateParser.parseRow(data.rows[0], bnConsultaSaldos, data.meta, bnAccount);
    expect(parsed.merchantRaw).toBe("ABOGADO");
    expect(parsed.direction).toBe("out");
    expect(parsed.currency).toBe("USD");
  });
});

describe("CsvTemplateParser — BAC sectioned", () => {
  const lines = [
    "Número de Clientes, Nombre, Producto, Moneda, Saldo Inicial",
    "1000001, ANA MARIA PRUEBA SOLANO, CR00010200001234567890, USD, 3948.11",
    "",
    "Detalle de Estado Bancario",
    "Fecha de Transacción, Referencia de Transacción, Código de Transacción, Descripción de Transacción, Débito de Transacción, Crédito de Transacción, Balance de Transacción",
    "01/10/2026, 406477115, TF, TEF A : 123456781             , 15.49, 0.00, 3932.62",
    "05/10/2026, 958480982, TS, SINPE MOVIL Gasolina_______   , 0.00, 0.00, 3870.56",
    "",
    "Resumen de Estado Bancario",
    "Código Transacción Totales , Cantidad Débitos Totales, Montos Débitos Totales, Cantidad Créditos Totales, Montos Créditos Totales",
    "Total, 1, 15.49, 0, 0.00",
  ];

  it("reads the preamble and the detail rows until the blank line", () => {
    const data = CsvTemplateParser.extract(lines, bacTransaccionesMes);
    expect(data.meta).toMatchObject({ currency: "USD", iban: "CR00010200001234567890", holderName: "ANA MARIA PRUEBA SOLANO" });
    expect(data.rows).toHaveLength(2);
    expect(data.rows[0].line).toBe(6);
    expect(data.checksum).toEqual({ expectedOutMinor: 1549, expectedInMinor: 0, expectedOutCount: 1, expectedInCount: 0 });
  });

  it("flags a row with neither a debit nor a credit as an error", () => {
    const data = CsvTemplateParser.extract(lines, bacTransaccionesMes);
    const account: Account = { id: "a", name: "BAC", bank: "BAC", currency: "USD", cardLast4s: [], transactionCount: 0, version: 1 };
    expect(() => CsvTemplateParser.parseRow(data.rows[1], bacTransaccionesMes, data.meta, account)).toThrow();
    // and a row with both sides set is also an error
    const both = { fields: { "fecha de transaccion": "01/10/2026", "referencia de transaccion": "1", "codigo de transaccion": "TF", "descripcion de transaccion": "x", "debito de transaccion": "5.00", "credito de transaccion": "5.00", "balance de transaccion": "0" }, line: 9 };
    expect(() => CsvTemplateParser.parseRow(both, bacTransaccionesMes, data.meta, account)).toThrow();
  });
});
