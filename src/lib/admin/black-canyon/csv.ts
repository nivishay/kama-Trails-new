import { displayIlPhone } from "./phones";
import {
  BOOKING_SOURCE_LABEL,
  PAYMENT_STATUS_LABEL,
  SEAT_STATUS_LABEL,
} from "./types";
import type { BookingWithDate } from "./queries";

// CSV export of bookings. The file holds customer names and phones, so it is built here as a pure
// function and served by an admin-only, no-store route. The one real danger in a CSV is formula
// injection: a cell starting with = + - @ (or a tab/CR) is run as a formula when opened in Excel or
// Sheets. Customer-typed fields (name, notes) can start with those, so every cell is neutralized.

const UTF8_BOM = "﻿";
const LINE_BREAK = "\r\n";
const FORMULA_TRIGGER_CHARS = ["=", "+", "-", "@", "\t", "\r"];
const FORMULA_NEUTRALIZER = "'";

export const BOOKING_CSV_HEADERS = [
  "תאריך טיול",
  "שם איש הקשר",
  "טלפון",
  "משתתפים",
  "משתתפים במקור",
  "סטטוס מקום",
  "תשלום",
  "מחיר כולל",
  "שולם",
  "מקור",
  "הגיעו בפועל",
  "סיבת אי-הגעה",
  "הערות",
] as const;

/** One safe CSV cell: formula-neutralized, and quoted when it holds a comma, quote or newline. */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (FORMULA_TRIGGER_CHARS.includes(text.trimStart().charAt(0))) {
    text = FORMULA_NEUTRALIZER + text;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csvLine(
  cells: ReadonlyArray<string | number | null | undefined>,
): string {
  return cells.map(csvCell).join(",");
}

/** UTF-8 (with BOM, so Excel reads Hebrew) CSV of the bookings, one row each. */
export function bookingsCsv(
  bookings: readonly BookingWithDate[],
  reasonNames: ReadonlyMap<string, string>,
): string {
  const rows = bookings.map((booking) =>
    csvLine([
      booking.tour_date,
      booking.contact_name,
      displayIlPhone(booking.phone),
      booking.participants,
      booking.original_participants,
      SEAT_STATUS_LABEL[booking.seat_status],
      PAYMENT_STATUS_LABEL[booking.payment_status],
      booking.price_total,
      booking.amount_paid,
      BOOKING_SOURCE_LABEL[booking.source],
      booking.attended_count,
      booking.absence_reason_id
        ? (reasonNames.get(booking.absence_reason_id) ?? "")
        : "",
      booking.notes,
    ]),
  );
  return (
    UTF8_BOM +
    [csvLine(BOOKING_CSV_HEADERS), ...rows].join(LINE_BREAK) +
    LINE_BREAK
  );
}

/** "kamatrails-bookings-YYYY-MM-DD.csv" — the date is ours (Israel today), never user input. */
export function bookingsCsvFilename(todayIso: string): string {
  return `kamatrails-bookings-${todayIso}.csv`;
}
