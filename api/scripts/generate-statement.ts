/**
 * Writes a synthetic BAC "Transacciones del mes" statement for the SC-004 load test (T142):
 * the layout of `docs/samples/bac-statement-usd.csv` and `bank-formats.md` §5, encoded in
 * ISO-8859-1 with CRLF line ends, with a summary whose `Total` line matches the rows.
 *
 *   node api/scripts/generate-statement.ts <out.csv> [rows=5000] [--merchants=A,B,...]
 *
 * With `--merchants` every row's description is one of the given merchant texts in turn,
 * followed by a store number, so rules saved for those merchants cover the rows (T093,
 * research R8). The kinds, amounts, and totals are those of the default file.
 *
 * Every value is made up. The holder and IBAN are the sample's, so the file imports into the
 * sample account "BAC dólares".
 */
import { writeFileSync } from "node:fs";

export interface StatementOptions {
  rows: number;
  iban?: string;
  holder?: string;
  /** Month of the rows, `YYYY-MM`. */
  month?: string;
  /** Merchant texts repeated over the rows, each with a store number (T093). */
  merchants?: string[];
}

/** Codes and descriptions of the sample's row kinds; the description column is 30 wide. */
const KINDS: { code: string; description: string; direction: "out" | "in" }[] = [
  { code: "TF", description: "TEF A : 987654321", direction: "out" },
  { code: "TS", description: "SINPE MOVIL Comercio_____", direction: "out" },
  { code: "MD", description: "DTR:pago_servicios_VT", direction: "out" },
  { code: "TF", description: "Pago Tarjeta Prueba 0000", direction: "out" },
  { code: "MC", description: "DTR SINPE PERSONA_PRUEBA", direction: "in" },
  { code: "3O", description: "INTERESES", direction: "in" },
];

function money(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

export function generateStatement(options: StatementOptions): Buffer {
  const { rows } = options;
  const iban = options.iban ?? "CR00010200001234567890";
  const holder = options.holder ?? "ANA MARIA PRUEBA SOLANO";
  const [year, month] = (options.month ?? "2026-10").split("-").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");

  // Deterministic amounts, so a re-run writes the same file (and the same hash).
  let seed = 42;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);

  const detail: string[] = [];
  const totals = new Map<string, { outN: number; out: number; inN: number; in: number }>();
  let balance = 50_000_000; // $500,000.00 opening balance
  const opening = balance;
  for (let i = 0; i < rows; i += 1) {
    const kind = KINDS[(next() >>> 16) % KINDS.length];
    const amount = 100 + ((next() >>> 8) % 20_000); // $1.00 – $200.99
    const day = String(1 + Math.floor((i * days) / rows)).padStart(2, "0");
    const ref = String(700_000_000 + i);
    const merchants = options.merchants ?? [];
    const description = merchants.length ? `${merchants[i % merchants.length]} ${10 + (i % 90)}`.slice(0, 30) : kind.description;
    balance += kind.direction === "in" ? amount : -amount;
    const debit = kind.direction === "out" ? money(amount) : "0.00";
    const credit = kind.direction === "in" ? money(amount) : "0.00";
    detail.push(`${day}/${mm}/${year}, ${ref}, ${kind.code}, ${description.padEnd(30)}, ${debit}, ${credit}, ${money(balance)} `);
    const t = totals.get(kind.code) ?? { outN: 0, out: 0, inN: 0, in: 0 };
    if (kind.direction === "out") { t.outN += 1; t.out += amount; } else { t.inN += 1; t.in += amount; }
    totals.set(kind.code, t);
  }

  const sum = { outN: 0, out: 0, inN: 0, in: 0 };
  const summary = [...totals].map(([code, t]) => {
    sum.outN += t.outN; sum.out += t.out; sum.inN += t.inN; sum.in += t.in;
    return `${code}, ${t.outN}, ${money(t.out)}, ${t.inN}, ${money(t.in)} `;
  });

  const lines = [
    "Número de Clientes, Nombre, Producto, Moneda, Saldo Inicial, Saldo en Libros, Retenidos y Diferidos, Saldo Disponible, Fecha, STBGAV, STBUNC, Mensaje1, Mensaje2, Mensaje3, Mensaje4, Mensaje5, Mensaje6 ",
    `1000001, ${holder}, ${iban}, USD, ${money(opening)}, ${money(balance)}, 0.00, ${money(balance)}, ${String(days).padStart(2, "0")}/${mm}/${year}, ${money(balance)}, 0.00, , , , , ,  `,
    "",
    "Detalle de Estado Bancario",
    "Fecha de Transacción, Referencia de Transacción, Código de Transacción, Descripción de Transacción, Débito de Transacción, Crédito de Transacción, Balance de Transacción ",
    ...detail,
    "",
    "Resumen de Estado Bancario",
    "Código Transacción Totales , Cantidad Débitos Totales, Montos Débitos Totales, Cantidad Créditos Totales, Montos Créditos Totales ",
    ...summary,
    `Total, ${sum.outN}, ${money(sum.out)}, ${sum.inN}, ${money(sum.in)} `,
    "",
  ];
  return Buffer.from(lines.join("\r\n"), "latin1");
}

if (process.argv[1]?.endsWith("generate-statement.ts")) {
  const args = process.argv.slice(2);
  const merchantsArg = args.find((a) => a.startsWith("--merchants="));
  const merchants = merchantsArg ? merchantsArg.slice("--merchants=".length).split(",").filter(Boolean) : undefined;
  const [out, rows = "5000"] = args.filter((a) => !a.startsWith("--"));
  if (!out) {
    console.error("usage: node api/scripts/generate-statement.ts <out.csv> [rows] [--merchants=A,B,...]");
    process.exit(1);
  }
  const bytes = generateStatement({ rows: Number(rows), merchants });
  writeFileSync(out, bytes);
  console.log(`${out}: ${rows} rows, ${bytes.length} bytes`);
}
