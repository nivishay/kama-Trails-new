import {
  approvedSeats,
  dayBookings,
  isCommitted,
  peopleIn,
  sumBy,
} from "./capacity";
import type { DaySummary } from "./attention";
import { hebrewShortDate } from "./hebrew-dates";
import { ils } from "./money";
import {
  RESERVATION_KIND_LABEL,
  RESERVATION_STATUS,
  SEAT_STATUS,
} from "./types";
import type {
  BookingRow,
  BusinessRulesRow,
  ReservationWithChildren,
  TourDayData,
} from "./types";

// Presentation rules for the day page, kept out of the component so they are testable. They turn
// domain rows into the exact Hebrew phrases the screen shows.

const NO_REFERENCE_LABEL = "ללא אסמכתה";

export function referenceLabel(reference: string): string {
  return reference || NO_REFERENCE_LABEL;
}

export interface ReservationLine {
  /** "מקורי · A-17" */
  title: string;
  /** Seats shown struck through (an authority-cancelled reservation's former seats). */
  struckSeats: number | null;
  /** "20 מקומות" / "0 מקומות" / "התבקשו 20 מקומות" */
  seatsText: string;
  /** "(אושרו 20, עם שינויים)" when approved changes made the live number differ. */
  changesNote: string | null;
  /** "לתשלום ₪2,000", or null while no amount is entered. */
  amountDueText: string | null;
}

export function reservationLine(
  reservation: ReservationWithChildren,
): ReservationLine {
  const base: ReservationLine = {
    title: `${RESERVATION_KIND_LABEL[reservation.kind]} · ${referenceLabel(reservation.reference)}`,
    struckSeats: null,
    seatsText: `התבקשו ${reservation.seats_requested} מקומות`,
    changesNote: null,
    amountDueText:
      reservation.amount_due === null
        ? null
        : `לתשלום ${ils(reservation.amount_due)}`,
  };

  if (reservation.status === RESERVATION_STATUS.CANCELLED_BY_AUTHORITY) {
    return {
      ...base,
      struckSeats: reservation.seats_approved ?? reservation.seats_requested,
      seatsText: "0 מקומות",
    };
  }
  if (reservation.status === RESERVATION_STATUS.CONFIRMED) {
    const live = approvedSeats(reservation);
    return {
      ...base,
      seatsText: `${live} מקומות`,
      changesNote:
        live === reservation.seats_approved
          ? null
          : `(אושרו ${reservation.seats_approved}, עם שינויים)`,
    };
  }
  return base;
}

/** "3 מתוך 5" for a partially cancelled booking, else just the count. */
export function participantsText(booking: BookingRow): string {
  const partiallyCancelled =
    booking.seat_status !== SEAT_STATUS.CANCELLED &&
    booking.participants < booking.original_participants;
  return partiallyCancelled
    ? `${booking.participants} מתוך ${booking.original_participants}`
    : String(booking.participants);
}

/** "משתתף אחד" / "5 משתתפים" — Hebrew needs the singular form for one. */
export function participantsCount(count: number): string {
  return count === 1 ? "משתתף אחד" : `${count} משתתפים`;
}

/** "08:30:00" → "08:30". */
function formatCutoff(cutoff: string): string {
  return cutoff.slice(0, 5);
}

/** "מועד ביטול: 1 ביולי, עד 14:00" or "…(שעה לא מאומתת)" while no cutoff time is set. */
export function deadlineLine(
  summary: Pick<DaySummary, "cancellationDeadline">,
  rules: Pick<BusinessRulesRow, "cancellation_cutoff_time">,
): string {
  const date = hebrewShortDate(summary.cancellationDeadline);
  const cutoff = rules.cancellation_cutoff_time;
  return cutoff
    ? `מועד ביטול: ${date}, עד ${formatCutoff(cutoff)}`
    : `מועד ביטול: ${date} (שעה לא מאומתת)`;
}

export interface PastDayCounts {
  planned: number;
  arrived: number;
  missing: number;
}

/** Past-day cards. "Active" = not cancelled; unrecorded attendance counts as nobody arrived. */
export function pastDayCounts(day: TourDayData): PastDayCounts {
  // Committed (held/confirmed) only: an inquiry never reserved a seat, so it was never expected
  // to arrive — the same rule as the attendance_missing flag.
  const active = dayBookings(day).filter(isCommitted);
  const planned = peopleIn(active);
  const arrived = sumBy(active, (booking) => booking.attended_count ?? 0);
  return { planned, arrived, missing: planned - arrived };
}

/** Non-cancelled bookings — what an authority cancellation leaves for the admin to re-check. */
export function activeBookingsCount(day: TourDayData): number {
  return dayBookings(day).filter(
    (booking) => booking.seat_status !== SEAT_STATUS.CANCELLED,
  ).length;
}
