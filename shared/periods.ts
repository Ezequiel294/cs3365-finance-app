import type { BudgetPeriod, BudgetState, WeekStart } from "./types";

/** The part of a budget its period depends on. */
export interface PeriodSpec {
  period: BudgetPeriod;
  startDate?: string;
  endDate?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** getUTCDay() of each week-start day. */
const WEEKDAY: Record<WeekStart, number> = { SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6 };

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

export function addDays(date: string, days: number): string {
  return format(new Date(parse(date).getTime() + days * DAY_MS));
}

/**
 * Pure date arithmetic on yyyy-mm-dd Costa Rica dates (003 research R5), used by the API to
 * count budgets and by the pages to label them. `date` is today: a weekly, monthly,
 * quarterly, or yearly period is the one containing it; a custom range is its own dates.
 */
export const PeriodCalculator = {
  periodStart(date: string, budget: PeriodSpec, weekStart: WeekStart = "MONDAY"): string {
    const d = parse(date);
    switch (budget.period) {
      case "WEEKLY":
        return addDays(date, -((d.getUTCDay() - WEEKDAY[weekStart] + 7) % 7));
      case "QUARTERLY":
        return format(new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1)));
      case "YEARLY":
        return `${date.slice(0, 4)}-01-01`;
      case "CUSTOM":
        return budget.startDate!;
      default:
        return `${date.slice(0, 7)}-01`;
    }
  },

  periodEnd(date: string, budget: PeriodSpec, weekStart: WeekStart = "MONDAY"): string {
    const start = PeriodCalculator.periodStart(date, budget, weekStart);
    const s = parse(start);
    switch (budget.period) {
      case "WEEKLY":
        return addDays(start, 6);
      case "QUARTERLY":
        return format(new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 3, 0)));
      case "YEARLY":
        return `${start.slice(0, 4)}-12-31`;
      case "CUSTOM":
        return budget.endDate!;
      default:
        return format(new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0)));
    }
  },

  daysInPeriod(date: string, budget: PeriodSpec, weekStart: WeekStart = "MONDAY"): number {
    return daysBetween(PeriodCalculator.periodStart(date, budget, weekStart), PeriodCalculator.periodEnd(date, budget, weekStart)) + 1;
  },

  /** Only a custom range is ever upcoming or ended (data-model.md BudgetState). */
  state(today: string, budget: PeriodSpec): BudgetState {
    if (budget.period !== "CUSTOM") return "running";
    if (today < budget.startDate!) return "upcoming";
    if (today > budget.endDate!) return "ended";
    return "running";
  },

  /** Days after `today` until the period ends; 0 on its last day and after an ended range. */
  daysLeft(today: string, budget: PeriodSpec, weekStart: WeekStart = "MONDAY"): number {
    const state = PeriodCalculator.state(today, budget);
    if (state === "ended") return 0;
    if (state === "upcoming") return PeriodCalculator.daysInPeriod(today, budget, weekStart);
    return daysBetween(today, PeriodCalculator.periodEnd(today, budget, weekStart));
  },

  /** Days from the period start to `today`, today included: 0 before a range, all of it after. */
  elapsedDays(today: string, budget: PeriodSpec, weekStart: WeekStart = "MONDAY"): number {
    const state = PeriodCalculator.state(today, budget);
    if (state === "upcoming") return 0;
    if (state === "ended") return PeriodCalculator.daysInPeriod(today, budget, weekStart);
    return daysBetween(PeriodCalculator.periodStart(today, budget, weekStart), today) + 1;
  },

  /** Every date from `start` to `end`, both included. */
  dates(start: string, end: string): string[] {
    const out: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  },
};

/** n ÷ d rounded half away from zero, on integers (research R6); d > 0. */
export function roundDiv(n: number, d: number): number {
  const q = Math.floor((2 * Math.abs(n) + d) / (2 * d));
  return n < 0 ? -q : q;
}
