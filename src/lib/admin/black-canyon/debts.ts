import { isCommitted } from "./capacity";
import { fromAgorot, sumShekels, toAgorot } from "./money";
import {
  PAYMENT_KIND,
  RESERVATION_STATUS,
  type AuthorityPaymentRow,
  type BookingRow,
  type ReservationWithDate,
  type StatusLabel,
} from "./types";

// Money owed to the INPA and by customers. ILS only. A missing amount is "not set", never zero.
// Sums run in integer agorot (see money.ts) and round once at the edge.

/** Payments minus refunds for one reservation. */
export function paidToAuthority(
  payments: readonly AuthorityPaymentRow[],
): number {
  const agorot = payments.reduce(
    (total, payment) =>
      payment.kind === PAYMENT_KIND.REFUND
        ? total - toAgorot(payment.amount)
        : total + toAgorot(payment.amount),
    0,
  );
  return fromAgorot(agorot);
}

export interface ReservationDebt {
  reservation: ReservationWithDate;
  /** null = no amount entered yet. */
  amountDue: number | null;
  paid: number;
  /** amountDue − paid; null when no amount is set. May be negative (overpaid). */
  open: number | null;
  state: StatusLabel;
}

export interface AuthorityDebts {
  rows: ReservationDebt[];
  /** Cancelled by the INPA but with money paid on them — "לבדוק זיכוי". */
  checkRefund: ReservationDebt[];
  totalDue: number;
  totalPaid: number;
  /** Only positive opens; an overpaid reservation does not offset another's debt. */
  totalOpen: number;
  amountMissingCount: number;
}

function debtState(
  amountDue: number | null,
  paid: number,
  open: number | null,
): StatusLabel {
  if (amountDue === null || open === null)
    return { text: "סכום לא הוזן", tone: "grey" };
  if (open <= 0) return { text: "שולם", tone: "ok" };
  if (paid > 0) return { text: "שולם חלקית", tone: "amber" };
  return { text: "פתוח", tone: "red" };
}

function buildDebt(reservation: ReservationWithDate): ReservationDebt {
  const amountDue = reservation.amount_due;
  const paid = paidToAuthority(reservation.payments);
  const open =
    amountDue === null
      ? null
      : fromAgorot(toAgorot(amountDue) - toAgorot(paid));
  return {
    reservation,
    amountDue,
    paid,
    open,
    state: debtState(amountDue, paid, open),
  };
}

function byDateThenCreated(
  a: ReservationWithDate,
  b: ReservationWithDate,
): number {
  return (
    a.tour_date.localeCompare(b.tour_date) ||
    a.created_at.localeCompare(b.created_at)
  );
}

/** Every confirmed reservation with what is due, paid and open, plus the refund-check list. */
export function authorityDebts(
  reservations: readonly ReservationWithDate[],
): AuthorityDebts {
  const rows: ReservationDebt[] = [];
  const checkRefund: ReservationDebt[] = [];
  for (const reservation of [...reservations].sort(byDateThenCreated)) {
    const debt = buildDebt(reservation);
    if (reservation.status === RESERVATION_STATUS.CONFIRMED) {
      rows.push(debt);
    } else if (
      reservation.status === RESERVATION_STATUS.CANCELLED_BY_AUTHORITY &&
      debt.paid > 0
    ) {
      checkRefund.push(debt);
    }
  }

  const withAmount = rows.filter((row) => row.amountDue !== null);
  return {
    rows,
    checkRefund,
    totalDue: sumShekels(withAmount.map((row) => row.amountDue as number)),
    totalPaid: sumShekels(withAmount.map((row) => row.paid)),
    totalOpen: sumShekels(
      withAmount.map((row) => row.open as number).filter((open) => open > 0),
    ),
    amountMissingCount: rows.length - withAmount.length,
  };
}

/** The booking columns the customer-debt rules read. */
export type BookingMoney = Pick<
  BookingRow,
  "seat_status" | "price_total" | "amount_paid"
>;

/** What a customer still owes, or null if no price was recorded. Never negative. */
export function customerOpenAmount(
  booking: Pick<BookingRow, "price_total" | "amount_paid">,
): number | null {
  if (booking.price_total === null) return null;
  return fromAgorot(
    Math.max(toAgorot(booking.price_total) - toAgorot(booking.amount_paid), 0),
  );
}

export interface CustomerDebt {
  totalOpen: number;
  /** Bookings with money still owed. */
  openCount: number;
  /** Active bookings with no price recorded. */
  priceMissingCount: number;
}

/** Money customers still owe on ACTIVE (held or confirmed) bookings. */
export function customerDebt(bookings: readonly BookingMoney[]): CustomerDebt {
  const openAmounts: number[] = [];
  let priceMissingCount = 0;
  for (const booking of bookings.filter(isCommitted)) {
    const open = customerOpenAmount(booking);
    if (open === null) priceMissingCount += 1;
    else if (open > 0) openAmounts.push(open);
  }
  return {
    totalOpen: sumShekels(openAmounts),
    openCount: openAmounts.length,
    priceMissingCount,
  };
}
