import type { DepartureStatus } from "@/lib/catalog/types";
import type { AdminBooking } from "./bookings";

type BookingState = Pick<
  AdminBooking,
  "status" | "participants_count" | "payment"
>;

/** A booking that occupies seats: confirmed, or held while awaiting payment. */
function occupiesSeats(booking: BookingState): boolean {
  return booking.status === "confirmed" || booking.status === "held";
}

/**
 * Whether there is still something to cancel: a live booking, or an expired one that was paid for
 * (the payment arrived after the hold lapsed, #43), whose money has to go back to the customer.
 */
export function isCancellable(booking: BookingState): boolean {
  return (
    occupiesSeats(booking) ||
    (booking.status === "expired" && booking.payment.netPaid > 0)
  );
}

/** Why an edit to a departure must be refused given its bookings, in Hebrew, or null if it's fine. */
export function departureEditProblem(
  current: { trail_id: string; status: DepartureStatus },
  next: { trail_id: string; status: DepartureStatus; max_capacity: number },
  bookings: BookingState[],
): string | null {
  const live = bookings.filter(occupiesSeats);

  // Setting the status alone would leave the customers registered and their money unreturned.
  if (
    next.status === "cancelled" &&
    current.status !== "cancelled" &&
    bookings.some(isCancellable)
  ) {
    return 'ליציאה יש הזמנות. כדי לבטל אותה ולהחזיר ללקוחות את הכסף, השתמשו בכפתור "ביטול היציאה" במסך ההזמנות של היציאה.';
  }
  if (next.trail_id !== current.trail_id && live.length > 0) {
    return "אי אפשר להחליף מסלול ביציאה שיש לה הזמנות פעילות.";
  }
  const seatsTaken = live.reduce(
    (sum, booking) => sum + booking.participants_count,
    0,
  );
  if (next.max_capacity < seatsTaken) {
    return `כבר נרשמו ${seatsTaken} משתתפים, והקיבולת לא יכולה להיות נמוכה מזה.`;
  }
  return null;
}
