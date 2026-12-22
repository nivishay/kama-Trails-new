import { addDays, parseIsoDate, toIsoDate } from "./iso-dates";

// Month-calendar geometry. Weeks start on Sunday (the Israeli week), so in a right-to-left grid
// Sunday is the first (rightmost) column.

export const MIN_CALENDAR_YEAR = 2000;
export const MAX_CALENDAR_YEAR = 2100;
const DAYS_IN_WEEK = 7;
const MONTHS_IN_YEAR = 12;

export interface YearMonth {
  year: number;
  month: number;
}

/** Parse URL segments; null when not an integer month 1–12 of a year in the supported range. */
export function parseYearMonth(
  yearParam: string,
  monthParam: string,
): YearMonth | null {
  const year = Number(yearParam);
  const month = Number(monthParam);
  const valid =
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    year >= MIN_CALENDAR_YEAR &&
    year <= MAX_CALENDAR_YEAR &&
    month >= 1 &&
    month <= MONTHS_IN_YEAR;
  return valid ? { year, month } : null;
}

export function adjacentMonth(
  { year, month }: YearMonth,
  direction: 1 | -1,
): YearMonth {
  const index = year * MONTHS_IN_YEAR + (month - 1) + direction;
  return {
    year: Math.floor(index / MONTHS_IN_YEAR),
    month: (index % MONTHS_IN_YEAR) + 1,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function firstOfMonth({ year, month }: YearMonth): string {
  return `${year}-${pad(month)}-01`;
}

export function lastOfMonth(target: YearMonth): string {
  const nextFirst = firstOfMonth(adjacentMonth(target, 1));
  return addDays(nextFirst, -1);
}

export interface MonthGrid {
  /** Empty cells before the 1st, so it lands under the right weekday (Sunday = 0). */
  leadingBlanks: number;
  /** Every date of the month, "YYYY-MM-DD". */
  days: string[];
}

export function monthGrid(target: YearMonth): MonthGrid {
  const first = firstOfMonth(target);
  const last = lastOfMonth(target);
  const leadingBlanks = parseIsoDate(first).getUTCDay() % DAYS_IN_WEEK;
  const dayCount = parseIsoDate(last).getUTCDate();
  const days = Array.from({ length: dayCount }, (_, index) =>
    toIsoDate(new Date(Date.UTC(target.year, target.month - 1, index + 1))),
  );
  return { leadingBlanks, days };
}
