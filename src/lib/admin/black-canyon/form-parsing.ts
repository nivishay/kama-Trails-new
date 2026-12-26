import {
  amountField,
  fail,
  noteField,
  oneOf,
  referenceField,
  text,
  validIsoDate,
  wholeNumber,
  type FormFields,
  type ParseResult,
} from "./form-fields";
import { MIN_PHONE_DIGITS, normalizeIlPhone, phoneDigitCount } from "./phones";
import {
  BOOKING_SOURCE,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  SEAT_STATUS,
  type ReservationStatus,
  type SeatStatus,
} from "./types";
import type {
  AttendanceInput,
  NewBookingInput,
  NewReservationInput,
} from "./operations";

export { validIsoDate, type FormFields, type ParseResult };

const MAX_NOTES_LENGTH = 2000;
const MAX_CONTACT_NAME_LENGTH = 120;
const DEFAULT_RESERVATION_STATUS = RESERVATION_STATUS.CONFIRMED;

const RESERVATION_FORM_STATUSES: readonly ReservationStatus[] = [
  RESERVATION_STATUS.CONFIRMED,
  RESERVATION_STATUS.SUBMITTED,
  RESERVATION_STATUS.NOT_SUBMITTED,
];

// Turns submitted form fields into the typed inputs of operations.ts, with friendly Hebrew errors.
// Pure: takes anything with `get(name)` (FormData fits), touches no I/O. The RPCs still re-check
// everything — this only saves a round trip and words the message well.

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

  const reference = referenceField(fields);
  if (!reference.ok) return reference;

  const amountDue = amountField(fields, "amount_due");
  if (amountDue === "invalid") return fail("הסכום לתשלום אינו תקין.");

  return {
    ok: true,
    value: {
      seats,
      status,
      reference: reference.value,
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

/** What the create and edit forms share: everything but the participant count. */
type BookingDetails = Omit<NewBookingInput, "participants">;

const ALL_SEAT_STATUSES = Object.values(SEAT_STATUS);
const SEAT_STATUSES_ON_CREATE = ALL_SEAT_STATUSES.filter(
  (status) => status !== SEAT_STATUS.CANCELLED,
);
const ALL_PAYMENT_STATUSES = Object.values(PAYMENT_STATUS);
const ALL_SOURCES = Object.values(BOOKING_SOURCE);

function parseBookingCommon(
  fields: FormFields,
  allowedSeatStatuses: readonly SeatStatus[],
): ParseResult<BookingDetails> {
  const day = validIsoDate(text(fields, "day"));
  if (!day) return fail("יש לבחור תאריך טיול תקין.");

  const contactName = text(fields, "contact_name");
  if (!contactName) return fail("יש להזין שם איש קשר.");
  if (contactName.length > MAX_CONTACT_NAME_LENGTH) {
    return fail("שם איש הקשר ארוך מדי.");
  }

  const phone = normalizeIlPhone(text(fields, "phone"));
  if (phoneDigitCount(phone) < MIN_PHONE_DIGITS) {
    return fail("מספר הטלפון קצר מדי.");
  }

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
): ParseResult<BookingDetails> {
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

  // At least one stays and at least one leaves; anything else is a full cancellation or a typo.
  const newParticipants = wholeNumber(fields, "new_participants");
  if (
    newParticipants === null ||
    newParticipants < 1 ||
    newParticipants >= currentParticipants
  ) {
    return fail(`הכמות החדשה צריכה להיות בין 1 ל־${currentParticipants - 1}.`);
  }
  return { ok: true, value: { kind: "partial", newParticipants } };
}

export function parseAttendanceForm(
  fields: FormFields,
  participants: number,
): ParseResult<AttendanceInput> {
  // Blank clears a recorded attendance.
  if (text(fields, "attended") === "") {
    return {
      ok: true,
      value: { attended: null, absenceReasonId: null, absenceNote: "" },
    };
  }
  const attended = wholeNumber(fields, "attended");
  if (attended === null || attended < 0 || attended > participants) {
    return fail(`מספר המגיעים צריך להיות בין 0 ל־${participants}.`);
  }

  const absenceNote = noteField(fields, "absence_note");
  if (!absenceNote.ok) return absenceNote;
  const reasonId = text(fields, "absence_reason_id");
  return {
    ok: true,
    value: {
      attended,
      absenceReasonId: reasonId === "" ? null : reasonId,
      absenceNote: absenceNote.value,
    },
  };
}
