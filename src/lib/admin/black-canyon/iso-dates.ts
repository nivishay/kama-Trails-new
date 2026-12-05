import { ISRAEL_TIME_ZONE } from "@/lib/format/timezone";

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

/** Whole days from `fromIso` to `toIso` (negative when `toIso` is earlier). */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (parseIsoDate(toIso).getTime() - parseIsoDate(fromIso).getTime()) /
      MS_PER_DAY,
  );
}

/**
 * The Israel calendar date of a timestamptz from the DB ("2026-12-04T23:19:00+00:00" → "2026-12-05").
 * Slicing the string would give the UTC date, a day early for anything after midnight in Israel.
 */
export function israelDateOfInstant(isoInstant: string): string {
  const instant = new Date(isoInstant);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid timestamp: "${isoInstant}"`);
  }
  return israelTodayIso(instant);
}

/** Today's calendar date in Israel — never the server's local date. */
export function israelTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ISRAEL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Hour of day (0–23) in Israel. */
export function israelHour(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: ISRAEL_TIME_ZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

/** "d/M HH:mm" in Israel time, e.g. "4/12 21:05" — for the change log. */
export function formatIsraelDayMonthTime(isoInstant: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ISRAEL_TIME_ZONE,
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(isoInstant));
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  // Day and month are unpadded ("8/7"), hour and minute padded ("01:05").
  return `${Number(get("day"))}/${Number(get("month"))} ${get("hour")}:${get("minute")}`;
}
