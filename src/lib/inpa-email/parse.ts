// Turns the text of an automatic INPA (רשות הטבע והגנים) email into facts about one reservation.
// Pure, and strict on purpose: the emails are fixed templates, so anything missing or contradictory
// is reported as a problem for a person to handle, never guessed.

export const INPA_EMAIL_KIND = {
  SUBMITTED: "submitted",
  CONFIRMED: "confirmed",
  CANCELLED_BY_US: "cancelled_by_us",
  UNRECOGNIZED: "unrecognized",
} as const;
export type InpaEmailKind =
  (typeof INPA_EMAIL_KIND)[keyof typeof INPA_EMAIL_KIND];

export type InpaEmailProblem =
  | "unknown_type"
  | "other_site"
  | "missing_reference"
  | "missing_date"
  | "date_mismatch"
  | "missing_seats"
  | "conflicting_details";

export interface ParsedInpaEmail {
  kind: InpaEmailKind;
  /** Set exactly when `kind` is "unrecognized". */
  problem: InpaEmailProblem | null;
  reference: string | null;
  /** "YYYY-MM-DD" */
  tourDate: string | null;
  seats: number | null;
  pricePerSeat: number | null;
}

type RecognizedKind = Exclude<InpaEmailKind, "unrecognized">;

// Matched on the whole template sentence: words like "ביטול" and "אישור" appear in every email.
const KIND_PATTERNS: Record<RecognizedKind, RegExp> = {
  submitted: /בקשתך נמצאת בסטטוס ?: ?ממתין לאישור/,
  confirmed: /(?<!לא )אושרה הזמנתך/,
  cancelled_by_us: /בהתאם לבקשתכם ?,? ?בוטלה? תיאום/,
};

const BLACK_CANYON = /נקיק השחור/;
const REFERENCE = /(?<![A-Z0-9-])[A-Z]{2,8}-\d{4,10}(?![0-9-])/g;
const SEATS = /(?<![\d.,])(\d{1,3}) גולשים/g;
const PRICE_PER_SEAT = /(?<![\d.,])(\d{1,4}(?:\.\d{1,2})?) ש"ח לגולש/g;
const TOUR_DATE =
  /ביום (?:יום )?([א-ת]+)׳? ([א-ת]+)׳? (\d{1,2}), ?(\d{4})(?!\d)/g;

const MAX_SEATS = 200;

// Month names arrive abbreviated ("ספט׳"); the prefixes are unique and also match the full names.
const MONTH_PREFIXES = [
  "ינו",
  "פבר",
  "מר",
  "אפר",
  "מאי",
  "יונ",
  "יול",
  "אוג",
  "ספט",
  "אוק",
  "נוב",
  "דצמ",
];

/** Index = JS `getUTCDay()`. */
const WEEKDAY_NAMES = [
  ["א", "ראשון"],
  ["ב", "שני"],
  ["ג", "שלישי"],
  ["ד", "רביעי"],
  ["ה", "חמישי"],
  ["ו", "שישי"],
  ["ש", "שבת"],
];

/** One line of plain text: no invisible direction marks, one kind of quote, dash and space. */
export function normalizeEmailText(text: string): string {
  return text
    .replace(/[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[\u05F3'\u2018\u2019\u00B4`]/g, "׳")
    .replace(/[\u05F4\u201C\u201D]/g, '"')
    .replace(/[\u05BE\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function distinct<Value>(values: Value[]): Value[] {
  return [...new Set(values)];
}

type DateReading = { iso: string } | { mismatch: true };

/** The calendar date, or a mismatch when it does not exist or falls on another weekday. */
function readDate(match: RegExpMatchArray): DateReading {
  const [, weekday, monthName, day, year] = match;
  const month = MONTH_PREFIXES.findIndex((prefix) =>
    monthName.startsWith(prefix),
  );
  const date = new Date(Date.UTC(Number(year), month, Number(day)));
  const isRealDate =
    month >= 0 &&
    date.getUTCMonth() === month &&
    date.getUTCDate() === Number(day);
  if (!isRealDate || !WEEKDAY_NAMES[date.getUTCDay()].includes(weekday)) {
    return { mismatch: true };
  }
  return { iso: date.toISOString().slice(0, 10) };
}

interface Details {
  references: string[];
  dates: DateReading[];
  isoDates: string[];
  seats: number[];
  prices: number[];
}

function extractDetails(text: string): Details {
  const dates = [...text.matchAll(TOUR_DATE)].map(readDate);
  return {
    references: distinct([...text.matchAll(REFERENCE)].map(([code]) => code)),
    dates,
    isoDates: distinct(
      dates.flatMap((date) => ("iso" in date ? [date.iso] : [])),
    ),
    seats: distinct([...text.matchAll(SEATS)].map((match) => Number(match[1]))),
    prices: distinct(
      [...text.matchAll(PRICE_PER_SEAT)].map((match) => Number(match[1])),
    ),
  };
}

function findKinds(text: string): RecognizedKind[] {
  return (Object.keys(KIND_PATTERNS) as RecognizedKind[]).filter((kind) =>
    KIND_PATTERNS[kind].test(text),
  );
}

function findProblem(
  text: string,
  kinds: RecognizedKind[],
  details: Details,
): InpaEmailProblem | null {
  if (kinds.length === 0) return "unknown_type";
  const [kind] = kinds;
  const isCancellation = kind === INPA_EMAIL_KIND.CANCELLED_BY_US;
  // The cancellation template names no site; its reference must match a known reservation instead.
  if (!isCancellation && !BLACK_CANYON.test(text)) return "other_site";
  if (details.dates.some((date) => "mismatch" in date)) return "date_mismatch";

  const lists = [
    kinds,
    details.references,
    details.isoDates,
    details.seats,
    details.prices,
  ];
  if (lists.some((list) => list.length > 1)) return "conflicting_details";
  if (details.references.length === 0) return "missing_reference";
  if (details.isoDates.length === 0) return "missing_date";
  const [seats] = details.seats;
  const seatsUsable = seats >= 1 && seats <= MAX_SEATS;
  if (!isCancellation && !seatsUsable) return "missing_seats";
  return null;
}

function onlyValue<Value>(values: Value[]): Value | null {
  return values.length === 1 ? values[0] : null;
}

export function parseInpaEmail(rawText: string): ParsedInpaEmail {
  const text = normalizeEmailText(rawText);
  const kinds = findKinds(text);
  const details = extractDetails(text);
  const problem = findProblem(text, kinds, details);
  const seats = onlyValue(details.seats);

  return {
    kind: problem ? INPA_EMAIL_KIND.UNRECOGNIZED : kinds[0],
    problem,
    reference: onlyValue(details.references),
    tourDate: onlyValue(details.isoDates),
    seats: seats !== null && seats >= 1 && seats <= MAX_SEATS ? seats : null,
    pricePerSeat: onlyValue(details.prices),
  };
}
