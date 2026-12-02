import type { BudgetPeriod } from "./types";

/** The part of a budget its period depends on. */
export interface PeriodSpec {
  period: BudgetPeriod;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Days from `from` to `to`, both yyyy-mm-dd. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / DAY_MS);
}

/**
 * Pure date arithmetic on yyyy-mm-dd Costa Rica dates (003 research R5), used by the API to
 * count budgets and by the pages to label them. 03-S02 needs calendar months only.
 */
export const PeriodCalculator = {
  periodStart(date: string, _budget: PeriodSpec): string {
    return `${date.slice(0, 7)}-01`;
  },

  periodEnd(date: string, budget: PeriodSpec): string {
    const start = parse(PeriodCalculator.periodStart(date, budget));
    return format(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)));
  },

  daysInPeriod(date: string, budget: PeriodSpec): number {
    return daysBetween(PeriodCalculator.periodStart(date, budget), PeriodCalculator.periodEnd(date, budget)) + 1;
  },

  /** Days after `today` until the period ends; 0 on its last day. */
  daysLeft(today: string, budget: PeriodSpec): number {
    return daysBetween(today, PeriodCalculator.periodEnd(today, budget));
  },

  /** Days from the period start to `today`, today included. */
  elapsedDays(today: string, budget: PeriodSpec): number {
    return daysBetween(PeriodCalculator.periodStart(today, budget), today) + 1;
  },

  /** Every date from `start` to `end`, both included. */
  dates(start: string, end: string): string[] {
    const out: string[] = [];
    for (let d = parse(start); format(d) <= end; d = new Date(d.getTime() + DAY_MS)) out.push(format(d));
    return out;
  },
};

/** n ÷ d rounded half away from zero, on integers (research R6); d > 0. */
export function roundDiv(n: number, d: number): number {
  const q = Math.floor((2 * Math.abs(n) + d) / (2 * d));
  return n < 0 ? -q : q;
}
