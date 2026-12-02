const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

/** Whether a yyyy-mm-dd string is a date that exists (no 31 February, no month 13). */
export function isCalendarDate(iso: string): boolean {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** Date and time helpers (bank-formats.md §1). */
export const DateParser = {
  /** dd/mm/yyyy → yyyy-mm-dd. */
  dmy(text: string): string {
    const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) throw new Error(`Unreadable date: ${text}`);
    const [, d, mo, y] = m;
    const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!isCalendarDate(iso)) throw new Error(`Unreadable date: ${text}`);
    return iso;
  },

  /** Three-letter month, Spanish or English, any case → 1–12. */
  month(text: string): number {
    const key = text.trim().slice(0, 3).toLowerCase();
    const value = MONTHS[key];
    if (!value) throw new Error(`Unknown month: ${text}`);
    return value;
  },

  /** `a`/`p` meridiem to 24-hour when given; otherwise the hour is already 24-hour. */
  time(hour: number, minute: number, ampm?: string): string {
    let h = hour;
    if (ampm) {
      const lower = ampm.toLowerCase();
      if (lower.startsWith("a")) h = hour === 12 ? 0 : hour;
      else h = hour === 12 ? 12 : hour + 12;
    }
    return `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  },
};
