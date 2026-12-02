/** Shared CSV decoding helpers (bank-formats.md §1). */
export const CsvReader = {
  /** Decode as UTF-8 (fatal), else Windows-1252; strip a BOM; split on CRLF or LF. */
  decode(bytes: Uint8Array): string[] {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return text.split(/\r?\n/);
  },

  /** Trim, NFD, drop combining accents, lower-case; for header and marker comparison only. */
  normalize(text: string): string {
    return text
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  },

  /** Split a line on a delimiter and trim each field. */
  split(line: string, delimiter: string): string[] {
    return line.split(delimiter).map((f) => f.trim());
  },
};
