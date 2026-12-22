import { addDays } from "./iso-dates";
import {
  CHANGE_STATUS,
  PAYMENT_STATUS,
  RESERVATION_KIND,
  RESERVATION_STATUS,
  SEAT_STATUS,
  type AuthorityChangeRow,
  type AuthorityPaymentRow,
  type BookingRow,
  type DeadlineRules,
  type ReservationStatus,
  type ReservationWithChildren,
  type SeatStatus,
  type TourDayData,
} from "./types";

// Builders for the pure-logic unit tests (the equivalent of Django's conftest.py fixtures).
// Not imported by production code.

/** A fixed "today" so every test is deterministic. */
export const TODAY = "2027-07-08";

export const DEFAULT_RULES: DeadlineRules = {
  cancellation_days_before: 7,
  deadline_warning_days: 2,
};

let nextId = 0;
function uniqueId(prefix: string): string {
  nextId += 1;
  return `${prefix}-${nextId}`;
}

export function makeReservation(
  overrides: Partial<ReservationWithChildren> = {},
): ReservationWithChildren {
  const id = uniqueId("reservation");
  return {
    id,
    tour_day_id: "day-1",
    kind: RESERVATION_KIND.ORIGINAL,
    status: RESERVATION_STATUS.CONFIRMED,
    seats_requested: 20,
    seats_approved: 20,
    reference: "",
    amount_due: null,
    requested_at: null,
    confirmed_at: null,
    cancelled_at: null,
    created_at: `2027-01-01T00:00:${String(nextId).padStart(2, "0")}Z`,
    changes: [],
    payments: [],
    ...overrides,
  };
}

export function makeChange(
  overrides: Partial<AuthorityChangeRow> = {},
): AuthorityChangeRow {
  return {
    id: uniqueId("change"),
    reservation_id: "reservation-1",
    kind: "reduce",
    seats_delta: 0,
    status: CHANGE_STATUS.REQUESTED,
    requested_at: null,
    decided_at: null,
    reference: "",
    ...overrides,
  };
}

export function makePayment(
  overrides: Partial<AuthorityPaymentRow> = {},
): AuthorityPaymentRow {
  return {
    id: uniqueId("payment"),
    reservation_id: "reservation-1",
    kind: "payment",
    amount: 100,
    paid_on: TODAY,
    method: "",
    reference: "",
    note: "",
    ...overrides,
  };
}

export function makeBooking(
  participants = 4,
  seatStatus: SeatStatus = SEAT_STATUS.CONFIRMED,
  overrides: Partial<BookingRow> = {},
): BookingRow {
  return {
    id: uniqueId("booking"),
    tour_id: "tour-1",
    contact_name: "לקוח בדיקה",
    phone: "+972500000101",
    participants,
    original_participants: participants,
    seat_status: seatStatus,
    payment_status: PAYMENT_STATUS.UNPAID,
    price_total: null,
    amount_paid: 0,
    source: "phone",
    notes: "",
    attended_count: null,
    absence_reason_id: null,
    absence_note: "",
    ...overrides,
  };
}

interface MakeDayOptions {
  /** Days from TODAY (negative = in the past). */
  offset?: number;
  /** Seats on the single reservation; 0 means no reservation at all. */
  seats?: number;
  status?: ReservationStatus;
  bookings?: BookingRow[];
}

/** A tour day `offset` days from TODAY with one reservation (default: confirmed, 20 seats). */
export function makeDay({
  offset = 7,
  seats = 20,
  status = RESERVATION_STATUS.CONFIRMED,
  bookings = [],
}: MakeDayOptions = {}): TourDayData {
  const reservations =
    seats > 0
      ? [
          makeReservation({
            status,
            seats_requested: seats,
            seats_approved: seats,
          }),
        ]
      : [];
  return {
    id: uniqueId("day"),
    date: addDays(TODAY, offset),
    reservations,
    tours: [{ id: "tour-1", bookings }],
  };
}
