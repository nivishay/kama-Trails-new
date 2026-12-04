import {
  CHANGE_KIND,
  CHANGE_STATUS,
  COMMITTED_SEAT_STATUSES,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  type BookingRow,
  type ReservationWithChildren,
  type TourDayData,
} from "./types";

// Approved seats, committed seats and the balance between them. Pure: works on the plain objects
// the data layer returns. Money rules live in debts.ts.

export interface SeatCounts {
  approved: number;
  committed: number;
  committedUnpaid: number;
  /** approved − committed. Negative means a shortfall at the INPA. */
  balance: number;
}

/**
 * Seats the INPA has actually approved for one reservation. Only a confirmed reservation counts,
 * plus APPROVED changes; a merely requested change never affects the number. An approved cancel
 * zeroes the reservation.
 */
export function approvedSeats(reservation: ReservationWithChildren): number {
  if (reservation.status !== RESERVATION_STATUS.CONFIRMED) return 0;
  const approvedChanges = reservation.changes.filter(
    (change) => change.status === CHANGE_STATUS.APPROVED,
  );
  if (approvedChanges.some((change) => change.kind === CHANGE_KIND.CANCEL))
    return 0;
  const delta = approvedChanges.reduce(
    (total, change) => total + change.seats_delta,
    0,
  );
  return Math.max((reservation.seats_approved ?? 0) + delta, 0);
}

/** Held and confirmed bookings hold seats, paid or not. Inquiries and cancelled never do. */
export function isCommitted(booking: Pick<BookingRow, "seat_status">): boolean {
  return COMMITTED_SEAT_STATUSES.includes(booking.seat_status);
}

/** Every booking of every tour on the day, in a stable order. */
export function dayBookings(day: TourDayData): BookingRow[] {
  return day.tours.flatMap((tour) => tour.bookings);
}

/** Seat totals for a day. Several tours on one date count against ALL its reservations. */
export function seatCounts(day: TourDayData): SeatCounts {
  const approved = day.reservations.reduce(
    (total, reservation) => total + approvedSeats(reservation),
    0,
  );
  const committedBookings = dayBookings(day).filter(isCommitted);
  const committed = committedBookings.reduce(
    (total, booking) => total + booking.participants,
    0,
  );
  const committedUnpaid = committedBookings
    .filter((booking) => booking.payment_status === PAYMENT_STATUS.UNPAID)
    .reduce((total, booking) => total + booking.participants, 0);
  return {
    approved,
    committed,
    committedUnpaid,
    balance: approved - committed,
  };
}

/** Sum of several days' counts (for the home page stat cards). */
export function totalSeatCounts(counts: readonly SeatCounts[]): SeatCounts {
  const approved = counts.reduce((total, count) => total + count.approved, 0);
  const committed = counts.reduce((total, count) => total + count.committed, 0);
  const committedUnpaid = counts.reduce(
    (total, count) => total + count.committedUnpaid,
    0,
  );
  return {
    approved,
    committed,
    committedUnpaid,
    balance: approved - committed,
  };
}
