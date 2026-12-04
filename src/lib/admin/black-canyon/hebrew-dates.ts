import { israelHour, parseIsoDate } from "./iso-dates";

// Hebrew formatting of Gregorian dates for the Black Canyon screens. Explicit arrays (not Intl) so
// the strings are exact and stable across Node/ICU versions.

export const HEBREW_MONTHS = [
  "ינואר",
  "פברואר",
  "מרץ",
  "אפריל",
  "מאי",
  "יוני",
  "יולי",
  "אוגוסט",
  "ספטמבר",
  "אוקטובר",
  "נובמבר",
  "דצמבר",
] as const;

/** Sunday-first, matching the calendar grid (index = JS `getUTCDay()`). */
export const HEBREW_WEEKDAYS = [
  "ראשון",
  "שני",
  "שלישי",
  "רביעי",
  "חמישי",
  "שישי",
  "שבת",
] as const;

const NOON_HOUR = 12;
const EVENING_HOUR = 18;

/** "2027-07-15" → "15 ביולי" */
export function hebrewShortDate(iso: string): string {
  const date = parseIsoDate(iso);
  return `${date.getUTCDate()} ב${HEBREW_MONTHS[date.getUTCMonth()]}`;
}

/** "2027-07-15" → "15 ביולי 2027" */
export function hebrewLongDate(iso: string): string {
  return `${hebrewShortDate(iso)} ${parseIsoDate(iso).getUTCFullYear()}`;
}

/** Short date, with the year only when it isn't `currentYear` ("15 ביולי" / "15 ביולי 2027"). */
export function hebrewDateInContext(iso: string, currentYear: number): string {
  return parseIsoDate(iso).getUTCFullYear() === currentYear
    ? hebrewShortDate(iso)
    : hebrewLongDate(iso);
}

/** "2027-07-15" → "חמישי" (shown as "יום חמישי") */
export function hebrewWeekday(iso: string): string {
  return HEBREW_WEEKDAYS[parseIsoDate(iso).getUTCDay()];
}

/** Month number 1–12 → "יולי". */
export function hebrewMonthName(month: number): string {
  const name = HEBREW_MONTHS[month - 1];
  if (!name) throw new Error(`Invalid month: ${month}`);
  return name;
}

/** Greeting by the hour in Israel: morning < 12, afternoon < 18, else evening. */
export function greetingForHour(hour: number): string {
  if (hour < NOON_HOUR) return "בוקר טוב";
  if (hour < EVENING_HOUR) return "צהריים טובים";
  return "ערב טוב";
}

export function greetingNow(now: Date = new Date()): string {
  return greetingForHour(israelHour(now));
}
