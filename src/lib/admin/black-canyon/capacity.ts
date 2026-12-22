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

export function sumBy<Item>(
  items: readonly Item[],
  pick: (item: Item) => number,
): number {
  return items.reduce((total, item) => total + pick(item), 0);
}

/** Total participants across bookings. */
export function peopleIn(bookings: readonly BookingRow[]): number {
  return sumBy(bookings, (booking) => booking.participants);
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
  const delta = sumBy(approvedChanges, (change) => change.seats_delta);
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
  const approved = sumBy(day.reservations, approvedSeats);
  const committedBookings = dayBookings(day).filter(isCommitted);
  const committed = peopleIn(committedBookings);
  const committedUnpaid = peopleIn(
    committedBookings.filter(
      (booking) => booking.payment_status === PAYMENT_STATUS.UNPAID,
    ),
  );
  return {
    approved,
    committed,
    committedUnpaid,
    balance: approved - committed,
  };
}
