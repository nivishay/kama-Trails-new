import { normalizeIlPhone } from "./phones";
import { parseIsoDate } from "./iso-dates";
import {
  validateAttendedCount,
  validatePartialCancelCount,
  validatePhone,
} from "./validation";
import {
  BOOKING_SOURCE,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  SEAT_STATUS,
  type BookingSource,
  type PaymentStatus,
  type ReservationStatus,
  type SeatStatus,
} from "./types";
import type {
  AttendanceInput,
  BookingChanges,
  NewBookingInput,
  NewReservationInput,
} from "./operations";

// Turns submitted form fields into the typed inputs of operations.ts, with friendly Hebrew errors.
// Pure: takes anything with `get(name)` (FormData fits), touches no I/O. The RPCs still re-check
// everything — this only saves a round trip and words the message well.

export interface FormFields {
  get(name: string): FormDataEntryValue | null;
}

export type ParseResult<Value> =
  { ok: true; value: Value } | { ok: false; error: string };

const MAX_REFERENCE_LENGTH = 60;
const MAX_ABSENCE_NOTE_LENGTH = 200;
const MAX_NOTES_LENGTH = 2000;
const MAX_CONTACT_NAME_LENGTH = 120;
const DEFAULT_RESERVATION_STATUS = RESERVATION_STATUS.CONFIRMED;

const RESERVATION_FORM_STATUSES: readonly ReservationStatus[] = [
  RESERVATION_STATUS.CONFIRMED,
  RESERVATION_STATUS.SUBMITTED,
  RESERVATION_STATUS.NOT_SUBMITTED,
];

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function text(fields: FormFields, name: string): string {
  return String(fields.get(name) ?? "").trim();
}

/** A whole number from the field, or null when it is blank or not a plain integer. */
function wholeNumber(fields: FormFields, name: string): number | null {
  const raw = text(fields, name);
  if (!/^-?\d+$/.test(raw)) return null;
  return Number(raw);
}

/** A non-negative amount (ILS) with up to two decimals. */
function amountField(
  fields: FormFields,
  name: string,
): "blank" | number | "invalid" {
  const raw = text(fields, name);
  if (raw === "") return "blank";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "invalid";
  return Number(raw);
}

function oneOf<Value extends string>(
  raw: string,
  allowed: readonly Value[],
): Value | null {
  return (allowed as readonly string[]).includes(raw) ? (raw as Value) : null;
}

/** "YYYY-MM-DD" that is a real calendar date, else null. */
export function validIsoDate(raw: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  try {
    parseIsoDate(raw);
    return raw;
  } catch {
    return null;
  }
}

export function parseDateField(fields: FormFields): ParseResult<string> {
  const date = validIsoDate(text(fields, "date"));
  return date ? { ok: true, value: date } : fail("יש לבחור תאריך תקין.");
}

export function parseReservationForm(
  fields: FormFields,
): ParseResult<NewReservationInput> {
  const seats = wholeNumber(fields, "seats");
  if (seats === null || seats < 1)
    return fail("מספר המקומות חייב להיות 1 ומעלה.");

  const status = oneOf(
    text(fields, "status") || DEFAULT_RESERVATION_STATUS,
    RESERVATION_FORM_STATUSES,
  );
  if (!status) return fail("סטטוס התיאום לא תקין.");

  const reference = text(fields, "reference");
  if (reference.length > MAX_REFERENCE_LENGTH) {
    return fail(`האסמכתה ארוכה מדי (עד ${MAX_REFERENCE_LENGTH} תווים).`);
  }

  const amountDue = amountField(fields, "amount_due");
  if (amountDue === "invalid") return fail("הסכום לתשלום אינו תקין.");

  return {
    ok: true,
    value: {
      seats,
      status,
      reference,
      // Blank → undefined so the database applies the default price per seat (if one is set).
      amountDue: amountDue === "blank" ? undefined : amountDue,
    },
  };
}

export function parseConfirmForm(fields: FormFields): ParseResult<number> {
  const seatsApproved = wholeNumber(fields, "seats_approved");
  if (seatsApproved === null || seatsApproved < 0) {
    return fail("מספר המקומות שאושרו חייב להיות 0 ומעלה.");
  }
  return { ok: true, value: seatsApproved };
}

interface BookingFormValues {
  day: string;
  contactName: string;
  phone: string;
  seatStatus: SeatStatus;
  paymentStatus: PaymentStatus;
  priceTotal: number | null | undefined;
  amountPaid: number;
  source: BookingSource;
  notes: string;
}

const ALL_SEAT_STATUSES = Object.values(SEAT_STATUS);
const SEAT_STATUSES_ON_CREATE = ALL_SEAT_STATUSES.filter(
  (status) => status !== SEAT_STATUS.CANCELLED,
);
const ALL_PAYMENT_STATUSES = Object.values(PAYMENT_STATUS);
const ALL_SOURCES = Object.values(BOOKING_SOURCE);

function parseBookingCommon(
  fields: FormFields,
  allowedSeatStatuses: readonly SeatStatus[],
): ParseResult<BookingFormValues> {
  const day = validIsoDate(text(fields, "day"));
  if (!day) return fail("יש לבחור תאריך טיול תקין.");

  const contactName = text(fields, "contact_name");
  if (!contactName) return fail("יש להזין שם איש קשר.");
  if (contactName.length > MAX_CONTACT_NAME_LENGTH) {
    return fail("שם איש הקשר ארוך מדי.");
  }

  const phone = normalizeIlPhone(text(fields, "phone"));
  const phoneError = validatePhone(phone);
  if (phoneError) return fail(phoneError);

  const seatStatus = oneOf(text(fields, "seat_status"), allowedSeatStatuses);
  if (!seatStatus) return fail("סטטוס המקום לא תקין.");
  const paymentStatus = oneOf(
    text(fields, "payment_status"),
    ALL_PAYMENT_STATUSES,
  );
  if (!paymentStatus) return fail("סטטוס התשלום לא תקין.");
  const source = oneOf(text(fields, "source"), ALL_SOURCES);
  if (!source) return fail("מקור הפנייה לא תקין.");

  const priceTotal = amountField(fields, "price_total");
  if (priceTotal === "invalid") return fail("המחיר הכולל אינו תקין.");
  const amountPaid = amountField(fields, "amount_paid");
  if (amountPaid === "invalid") return fail("הסכום ששולם אינו תקין.");

  const notes = text(fields, "notes");
  if (notes.length > MAX_NOTES_LENGTH) return fail("ההערות ארוכות מדי.");

  return {
    ok: true,
    value: {
      day,
      contactName,
      phone,
      seatStatus,
      paymentStatus,
      // Blank price → undefined so the database may fill it from the per-person price rule.
      priceTotal: priceTotal === "blank" ? undefined : priceTotal,
      amountPaid: amountPaid === "blank" ? 0 : amountPaid,
      source,
      notes,
    },
  };
}

export function parseNewBookingForm(
  fields: FormFields,
): ParseResult<NewBookingInput> {
  const common = parseBookingCommon(fields, SEAT_STATUSES_ON_CREATE);
  if (!common.ok) return common;

  const participants = wholeNumber(fields, "participants");
  if (participants === null || participants < 1) {
    return fail("מספר המשתתפים חייב להיות 1 ומעלה.");
  }
  return { ok: true, value: { ...common.value, participants } };
}

/** Edit: participants are not editable (changes go through cancellation); "cancelled" is allowed. */
export function parseEditBookingForm(
  fields: FormFields,
): ParseResult<BookingChanges> {
  const common = parseBookingCommon(fields, ALL_SEAT_STATUSES);
  if (!common.ok) return common;
  return {
    ok: true,
    value: {
      ...common.value,
      // On edit a blank price means "no price" — it must not be silently re-derived.
      priceTotal: common.value.priceTotal ?? null,
    },
  };
}

export type CancelDecision =
  { kind: "full" } | { kind: "partial"; newParticipants: number };

export function parseCancelForm(
  fields: FormFields,
  currentParticipants: number,
): ParseResult<CancelDecision> {
  const kind = text(fields, "cancel_kind");
  if (kind === "full") return { ok: true, value: { kind: "full" } };
  if (kind !== "partial") return fail("יש לבחור סוג ביטול.");

  const requested = wholeNumber(fields, "new_participants");
  const error = validatePartialCancelCount(
    currentParticipants,
    requested ?? NaN,
  );
  if (error) return fail(error);
  return {
    ok: true,
    value: { kind: "partial", newParticipants: requested as number },
  };
}

export function parseAttendanceForm(
  fields: FormFields,
  participants: number,
): ParseResult<AttendanceInput> {
  const raw = text(fields, "attended");
  // Blank clears a recorded attendance.
  if (raw === "") {
    return {
      ok: true,
      value: { attended: null, absenceReasonId: null, absenceNote: "" },
    };
  }
  const attended = wholeNumber(fields, "attended");
  const error = validateAttendedCount(participants, attended ?? NaN);
  if (error) return fail(error);

  const absenceNote = text(fields, "absence_note");
  if (absenceNote.length > MAX_ABSENCE_NOTE_LENGTH) {
    return fail(`ההערה ארוכה מדי (עד ${MAX_ABSENCE_NOTE_LENGTH} תווים).`);
  }
  const reasonId = text(fields, "absence_reason_id");
  return {
    ok: true,
    value: {
      attended,
      absenceReasonId: reasonId === "" ? null : reasonId,
      absenceNote,
    },
  };
}
