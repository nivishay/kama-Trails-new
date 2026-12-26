import {
  israelCalendarDate,
  utcIsoToIsraelWallTime,
} from "@/lib/format/timezone";

// Calendar-date helpers over plain "YYYY-MM-DD" strings (the DB `date` type has no time or zone).
// Arithmetic runs in UTC so it never shifts across a DST change or the server's local time zone.

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Parse "YYYY-MM-DD" into a UTC Date. Throws on malformed or impossible dates. */
export function parseIsoDate(iso: string): Date {
  const match = ISO_DATE_PATTERN.exec(iso);
  if (!match) throw new Error(`Invalid ISO date: "${iso}"`);
  const [, year, month, day] = match;
  const parsed = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  );
  if (toIsoDate(parsed) !== iso) throw new Error(`Invalid ISO date: "${iso}"`);
  return parsed;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return toIsoDate(new Date(parseIsoDate(iso).getTime() + days * MS_PER_DAY));
}

/** Today's calendar date in Israel — never the server's local date. */
export function israelTodayIso(now: Date = new Date()): string {
  return israelCalendarDate(now.toISOString());
}

/** Hour of day (0–23) in Israel. */
export function israelHour(now: Date = new Date()): number {
  return Number(utcIsoToIsraelWallTime(now.toISOString()).slice(11, 13));
}

/** "d/M HH:mm" in Israel time, e.g. "4/12 21:05" — for the change log. */
export function formatIsraelDayMonthTime(isoInstant: string): string {
  const [date, time] = utcIsoToIsraelWallTime(isoInstant).split("T");
  const [, month, day] = date.split("-").map(Number);
  return `${day}/${month} ${time}`;
}
