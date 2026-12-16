import type { SupabaseClient } from "@supabase/supabase-js";
import { callRpc } from "./rpc";
import type {
  AuthorityChangeRow,
  AuthorityPaymentRow,
  AuthorityReservationRow,
  BookingRow,
  BookingSource,
  ChangeKind,
  PaymentKind,
  PaymentStatus,
  ReservationStatus,
  SeatStatus,
} from "./types";

// Every write the Black Canyon screens perform — thin wrappers over the bc_* RPCs. The database is
// the authority (locks, invariants, audit); nothing here decides business rules. Inputs are
// camelCase; `undefined` means "leave unchanged / use the default", `null` means "set to null".

export interface TourDayRow {
  id: string;
  date: string;
  notes: string;
}

export interface NewBookingInput {
  /** "YYYY-MM-DD" */
  day: string;
  contactName: string;
  /** Already normalized (see phones.ts). */
  phone: string;
  participants: number;
  seatStatus?: SeatStatus;
  paymentStatus?: PaymentStatus;
  priceTotal?: number | null;
  amountPaid?: number;
  source?: BookingSource;
  notes?: string;
}

/** Fields an admin may edit on an existing booking. `participants` is deliberately absent. */
export interface BookingChanges {
  day?: string;
  contactName?: string;
  phone?: string;
  seatStatus?: SeatStatus;
  paymentStatus?: PaymentStatus;
  priceTotal?: number | null;
  amountPaid?: number;
  source?: BookingSource;
  notes?: string;
}

export interface AttendanceInput {
  /** null clears a recorded attendance. */
  attended: number | null;
  absenceReasonId?: string | null;
  absenceNote?: string;
}

export interface NewReservationInput {
  seats: number;
  status?: ReservationStatus;
  reference?: string;
  /** Omit to use the default price per seat from the business rules (if set). */
  amountDue?: number | null;
}

/** Fields an admin may edit on a reservation. `null` amountDue clears it ("not entered"). */
export interface ReservationChanges {
  reference?: string;
  amountDue?: number | null;
  seatsRequested?: number;
}

export interface AuthorityPaymentInput {
  reservationId: string;
  amount: number;
  /** "YYYY-MM-DD" */
  paidOn: string;
  kind?: PaymentKind;
  note?: string;
}

export interface NewChangeInput {
  reservationId: string;
  kind: ChangeKind;
  /** Negative for a reduction, positive for an increase; ignored for a cancellation. */
  seatsDelta: number;
  reference?: string;
}

// --- Tour days ------------------------------------------------------------------------------

export function getOrCreateTourDay(
  client: SupabaseClient,
  date: string,
): Promise<TourDayRow> {
  return callRpc<TourDayRow>(client, "bc_get_or_create_tour_day", {
    p_date: date,
  });
}

// --- Customer bookings ----------------------------------------------------------------------

export function createBooking(
  client: SupabaseClient,
  input: NewBookingInput,
): Promise<BookingRow> {
  return callRpc<BookingRow>(client, "bc_create_booking", {
    p_options: {
      day: input.day,
      contact_name: input.contactName,
      phone: input.phone,
      participants: input.participants,
      seat_status: input.seatStatus,
      payment_status: input.paymentStatus,
      price_total: input.priceTotal,
      amount_paid: input.amountPaid,
      source: input.source,
      notes: input.notes,
    },
  });
}

export function updateBooking(
  client: SupabaseClient,
  bookingId: string,
  changes: BookingChanges,
): Promise<BookingRow> {
  return callRpc<BookingRow>(client, "bc_update_booking", {
    p_id: bookingId,
    p_fields: {
      day: changes.day,
      contact_name: changes.contactName,
      phone: changes.phone,
      seat_status: changes.seatStatus,
      payment_status: changes.paymentStatus,
      price_total: changes.priceTotal,
      amount_paid: changes.amountPaid,
      source: changes.source,
      notes: changes.notes,
    },
  });
}

export function partialCancel(
  client: SupabaseClient,
  bookingId: string,
  newParticipants: number,
): Promise<BookingRow> {
  return callRpc<BookingRow>(client, "bc_partial_cancel", {
    p_id: bookingId,
    p_new_participants: newParticipants,
  });
}

export function fullCancel(
  client: SupabaseClient,
  bookingId: string,
): Promise<BookingRow> {
  return callRpc<BookingRow>(client, "bc_full_cancel", { p_id: bookingId });
}

export function recordAttendance(
  client: SupabaseClient,
  bookingId: string,
  input: AttendanceInput,
): Promise<BookingRow> {
  return callRpc<BookingRow>(client, "bc_record_attendance", {
    p_id: bookingId,
    p_attended: input.attended,
    p_reason: input.absenceReasonId ?? null,
    p_note: input.absenceNote ?? "",
  });
}

// --- INPA reservations ----------------------------------------------------------------------

export function addReservation(
  client: SupabaseClient,
  day: string,
  input: NewReservationInput,
): Promise<AuthorityReservationRow> {
  return callRpc<AuthorityReservationRow>(client, "bc_add_reservation", {
    p_day: day,
    p_opts: {
      seats: input.seats,
      status: input.status,
      reference: input.reference,
      amount_due: input.amountDue,
    },
  });
}

export function updateReservation(
  client: SupabaseClient,
  reservationId: string,
  changes: ReservationChanges,
): Promise<AuthorityReservationRow> {
  return callRpc<AuthorityReservationRow>(client, "bc_update_reservation", {
    p_id: reservationId,
    p_fields: {
      reference: changes.reference,
      amount_due: changes.amountDue,
      seats_requested: changes.seatsRequested,
    },
  });
}

export function confirmReservation(
  client: SupabaseClient,
  reservationId: string,
  seatsApproved: number,
): Promise<AuthorityReservationRow> {
  return callRpc<AuthorityReservationRow>(client, "bc_confirm_reservation", {
    p_id: reservationId,
    p_seats_approved: seatsApproved,
  });
}

export function cancelByAuthority(
  client: SupabaseClient,
  reservationId: string,
): Promise<AuthorityReservationRow> {
  return callRpc<AuthorityReservationRow>(client, "bc_cancel_by_authority", {
    p_id: reservationId,
  });
}

export function recordAuthorityPayment(
  client: SupabaseClient,
  input: AuthorityPaymentInput,
): Promise<AuthorityPaymentRow> {
  return callRpc<AuthorityPaymentRow>(client, "bc_record_authority_payment", {
    p_reservation_id: input.reservationId,
    p_amount: input.amount,
    p_paid_on: input.paidOn,
    p_kind: input.kind ?? "payment",
    p_note: input.note ?? "",
  });
}

// --- Authority changes ----------------------------------------------------------------------

export function addChange(
  client: SupabaseClient,
  input: NewChangeInput,
): Promise<AuthorityChangeRow> {
  return callRpc<AuthorityChangeRow>(client, "bc_add_change", {
    p_reservation_id: input.reservationId,
    p_kind: input.kind,
    p_seats_delta: input.seatsDelta,
    p_reference: input.reference ?? "",
  });
}

export function decideChange(
  client: SupabaseClient,
  changeId: string,
  decision: "approved" | "rejected",
  reference?: string,
): Promise<AuthorityChangeRow> {
  return callRpc<AuthorityChangeRow>(client, "bc_decide_change", {
    p_change_id: changeId,
    p_status: decision,
    p_reference: reference ?? null,
  });
}

// --- Retention ------------------------------------------------------------------------------

/** How many bookings are (dryRun) or were anonymized. 0 while no retention period is set. */
export function anonymizeOldBookings(
  client: SupabaseClient,
  dryRun: boolean,
): Promise<number> {
  return callRpc<number>(client, "bc_anonymize_old_bookings", {
    p_dry_run: dryRun,
  });
}
