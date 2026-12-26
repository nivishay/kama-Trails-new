// Black Canyon (הנקיק השחור) domain types and the single source of Hebrew labels.
// Pure data: no I/O. Enum values mirror the `bc_*` CHECK constraints in
// supabase/migrations/20261204120000_bc_foundation.sql; row shapes mirror what PostgREST returns
// (snake_case, numeric as number, dates as "YYYY-MM-DD").

export const RESERVATION_KIND = {
  ORIGINAL: "original",
  SUPPLEMENT: "supplement",
} as const;
export type ReservationKind =
  (typeof RESERVATION_KIND)[keyof typeof RESERVATION_KIND];

export const RESERVATION_STATUS = {
  NOT_SUBMITTED: "not_submitted",
  SUBMITTED: "submitted",
  CONFIRMED: "confirmed",
  REJECTED: "rejected",
  CANCELLED_BY_AUTHORITY: "cancelled_by_authority",
  /** We withdrew the request before the INPA approved it. */
  CANCELLED_BY_US: "cancelled_by_us",
} as const;
export type ReservationStatus =
  (typeof RESERVATION_STATUS)[keyof typeof RESERVATION_STATUS];

/** Cancelled by either side: the reservation is over and nothing more can be done to it. */
export function isCancelledReservation(status: ReservationStatus): boolean {
  return (
    status === RESERVATION_STATUS.CANCELLED_BY_AUTHORITY ||
    status === RESERVATION_STATUS.CANCELLED_BY_US
  );
}

export const CHANGE_KIND = {
  REDUCE: "reduce",
  INCREASE: "increase",
  CANCEL: "cancel",
} as const;
export type ChangeKind = (typeof CHANGE_KIND)[keyof typeof CHANGE_KIND];

export const CHANGE_STATUS = {
  REQUESTED: "requested",
  APPROVED: "approved",
  REJECTED: "rejected",
} as const;
export type ChangeStatus = (typeof CHANGE_STATUS)[keyof typeof CHANGE_STATUS];

export const PAYMENT_KIND = { PAYMENT: "payment", REFUND: "refund" } as const;
export type PaymentKind = (typeof PAYMENT_KIND)[keyof typeof PAYMENT_KIND];

export const SEAT_STATUS = {
  INQUIRY: "inquiry",
  HELD: "held",
  CONFIRMED: "confirmed",
  CANCELLED: "cancelled",
} as const;
export type SeatStatus = (typeof SEAT_STATUS)[keyof typeof SEAT_STATUS];

export const PAYMENT_STATUS = {
  UNPAID: "unpaid",
  DEPOSIT: "deposit",
  PAID: "paid",
  REFUND_PENDING: "refund_pending",
  REFUNDED: "refunded",
} as const;
export type PaymentStatus =
  (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

export const BOOKING_SOURCE = {
  WHATSAPP: "whatsapp",
  PHONE: "phone",
  WEBSITE: "website",
  EMAIL: "email",
  OTHER: "other",
} as const;
export type BookingSource =
  (typeof BOOKING_SOURCE)[keyof typeof BOOKING_SOURCE];

/** Seats that count as committed to customers — paid or not. Inquiries never count. */
export const COMMITTED_SEAT_STATUSES: readonly SeatStatus[] = [
  SEAT_STATUS.HELD,
  SEAT_STATUS.CONFIRMED,
];

export const RESERVATION_KIND_LABEL: Record<ReservationKind, string> = {
  original: "מקורי",
  supplement: "תוספת",
};

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  not_submitted: "טרם הוגש",
  submitted: "ממתין לאישור",
  confirmed: "אושר",
  rejected: "נדחה",
  cancelled_by_authority: "בוטל על ידי הרשות",
  cancelled_by_us: "בוטל לבקשתכם",
};

export const CHANGE_KIND_LABEL: Record<ChangeKind, string> = {
  reduce: "הקטנה",
  increase: "הגדלה",
  cancel: "ביטול",
};

export const CHANGE_STATUS_LABEL: Record<ChangeStatus, string> = {
  requested: "התבקש",
  approved: "אושר",
  rejected: "נדחה",
};

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  payment: "תשלום",
  refund: "זיכוי",
};

export const SEAT_STATUS_LABEL: Record<SeatStatus, string> = {
  inquiry: "פנייה חדשה",
  held: "מקום שמור",
  confirmed: "מאושר",
  cancelled: "בוטל",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "לא שולם",
  deposit: "מקדמה",
  paid: "שולם",
  refund_pending: "ממתין להחזר",
  refunded: "הוחזר",
};

export const BOOKING_SOURCE_LABEL: Record<BookingSource, string> = {
  whatsapp: "WhatsApp",
  phone: "טלפון",
  website: "אתר",
  email: "מייל",
  other: "אחר",
};

/** Colour family of a status pill. A pill always carries text too — never colour alone. */
export type Tone = "ok" | "amber" | "red" | "grey";

/** A pill's text and tone. `tone` is "" (and `text` empty) when there is nothing to show. */
export interface StatusLabel {
  text: string;
  tone: Tone | "";
}

export const RESERVATION_STATUS_PILL: Record<ReservationStatus, StatusLabel> = {
  not_submitted: { text: RESERVATION_STATUS_LABEL.not_submitted, tone: "grey" },
  submitted: { text: RESERVATION_STATUS_LABEL.submitted, tone: "grey" },
  confirmed: { text: RESERVATION_STATUS_LABEL.confirmed, tone: "ok" },
  rejected: { text: RESERVATION_STATUS_LABEL.rejected, tone: "red" },
  cancelled_by_authority: {
    text: RESERVATION_STATUS_LABEL.cancelled_by_authority,
    tone: "red",
  },
  cancelled_by_us: {
    text: RESERVATION_STATUS_LABEL.cancelled_by_us,
    tone: "grey",
  },
};

export const NO_STATUS_LABEL: StatusLabel = { text: "", tone: "" };

// --- Row shapes -----------------------------------------------------------------------------

export interface AuthorityChangeRow {
  id: string;
  reservation_id: string;
  kind: ChangeKind;
  seats_delta: number;
  status: ChangeStatus;
  requested_at: string | null;
  decided_at: string | null;
  reference: string;
}

export interface AuthorityPaymentRow {
  id: string;
  reservation_id: string;
  kind: PaymentKind;
  amount: number;
  paid_on: string;
  method: string;
  reference: string;
  note: string;
}

export interface AuthorityReservationRow {
  id: string;
  tour_day_id: string;
  kind: ReservationKind;
  status: ReservationStatus;
  seats_requested: number;
  seats_approved: number | null;
  reference: string;
  amount_due: number | null;
  requested_at: string | null;
  confirmed_at: string | null;
  /** When the INPA cancelled; null otherwise. */
  cancelled_at: string | null;
  created_at: string;
}

/** A reservation with the child rows the pure logic needs (loaded together by the data layer). */
export interface ReservationWithChildren extends AuthorityReservationRow {
  changes: AuthorityChangeRow[];
  payments: AuthorityPaymentRow[];
}

/** A reservation plus the date of its tour day. */
export interface ReservationWithDate extends ReservationWithChildren {
  /** "YYYY-MM-DD" */
  tour_date: string;
}

export interface BookingRow {
  id: string;
  tour_id: string;
  contact_name: string;
  phone: string;
  participants: number;
  original_participants: number;
  seat_status: SeatStatus;
  payment_status: PaymentStatus;
  price_total: number | null;
  amount_paid: number;
  source: BookingSource;
  notes: string;
  attended_count: number | null;
  absence_reason_id: string | null;
  absence_note: string;
}

export interface TourWithBookings {
  id: string;
  bookings: BookingRow[];
}

/** One tour day with everything its summary needs. */
export interface TourDayData {
  id: string;
  /** "YYYY-MM-DD" */
  date: string;
  reservations: ReservationWithChildren[];
  tours: TourWithBookings[];
}

export interface BusinessRulesRow {
  cancellation_days_before: number;
  /** "HH:MM:SS" or null when no cutoff time is set. */
  cancellation_cutoff_time: string | null;
  deadline_warning_days: number;
  default_price_per_seat: number | null;
  customer_price_per_person: number | null;
  booking_retention_months: number | null;
}

/** Just the rules the deadline/flag logic reads. */
export type DeadlineRules = Pick<
  BusinessRulesRow,
  "cancellation_days_before" | "deadline_warning_days"
>;

/** One row of `bc_audit_log`. */
export interface AuditLogRow {
  id: number;
  table_name: string;
  row_id: string | null;
  op: "I" | "U";
  old_row: Record<string, unknown> | null;
  new_row: Record<string, unknown>;
  changed_by_label: string;
  changed_at: string;
}
