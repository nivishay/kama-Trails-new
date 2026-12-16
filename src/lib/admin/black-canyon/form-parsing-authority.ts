import {
  amountField,
  fail,
  oneOf,
  text,
  validIsoDate,
  wholeNumber,
  type FormFields,
  type ParseResult,
} from "./form-fields";
import type {
  AuthorityPaymentInput,
  NewChangeInput,
  ReservationChanges,
} from "./operations";
import {
  CHANGE_KIND,
  PAYMENT_KIND,
  type ChangeKind,
  type PaymentKind,
} from "./types";

// Parsers for the authority-side forms (reservation detail and the debts payment form).

const MAX_REFERENCE_LENGTH = 60;
const MAX_PAYMENT_NOTE_LENGTH = 200;
const MIN_PAYMENT_AMOUNT = 1;
// A sanity bound far above any real tour price: a typo like an extra zero run should not pass.
const MAX_PAYMENT_AMOUNT = 1_000_000;
const MAX_SEATS_DELTA = 1000;
const ALL_CHANGE_KINDS = Object.values(CHANGE_KIND);
const ALL_PAYMENT_KINDS = Object.values(PAYMENT_KIND);

export function parseReservationEditForm(
  fields: FormFields,
): ParseResult<ReservationChanges> {
  const reference = text(fields, "reference");
  if (reference.length > MAX_REFERENCE_LENGTH) {
    return fail(`האסמכתה ארוכה מדי (עד ${MAX_REFERENCE_LENGTH} תווים).`);
  }
  const amountDue = amountField(fields, "amount_due");
  if (amountDue === "invalid") return fail("הסכום לתשלום אינו תקין.");
  const seatsRequested = wholeNumber(fields, "seats_requested");
  if (seatsRequested === null || seatsRequested < 1) {
    return fail("מספר המקומות חייב להיות 1 ומעלה.");
  }
  return {
    ok: true,
    value: {
      reference,
      // Blank clears the amount ("not entered") — it is never silently treated as zero.
      amountDue: amountDue === "blank" ? null : amountDue,
      seatsRequested,
    },
  };
}

export function parseChangeForm(
  fields: FormFields,
): ParseResult<Omit<NewChangeInput, "reservationId">> {
  const kind = oneOf<ChangeKind>(text(fields, "kind"), ALL_CHANGE_KINDS);
  if (!kind) return fail("יש לבחור סוג שינוי.");

  const reference = text(fields, "reference");
  if (reference.length > MAX_REFERENCE_LENGTH) {
    return fail(`האסמכתה ארוכה מדי (עד ${MAX_REFERENCE_LENGTH} תווים).`);
  }
  if (kind === CHANGE_KIND.CANCEL) {
    return { ok: true, value: { kind, seatsDelta: 0, reference } };
  }

  const amount = wholeNumber(fields, "seats_delta");
  if (amount === null || amount === 0 || Math.abs(amount) > MAX_SEATS_DELTA) {
    return fail("יש להזין מספר מקומות לשינוי.");
  }
  // The admin types a plain count; the sign follows the kind so it cannot be typed backwards.
  const seatsDelta =
    kind === CHANGE_KIND.REDUCE ? -Math.abs(amount) : Math.abs(amount);
  return { ok: true, value: { kind, seatsDelta, reference } };
}

export function parsePaymentForm(
  fields: FormFields,
): ParseResult<Omit<AuthorityPaymentInput, "reservationId">> {
  const amount = amountField(fields, "amount");
  if (amount === "blank" || amount === "invalid") {
    return fail("יש להזין סכום תקין.");
  }
  if (amount < MIN_PAYMENT_AMOUNT || amount > MAX_PAYMENT_AMOUNT) {
    return fail(
      `הסכום צריך להיות בין ₪${MIN_PAYMENT_AMOUNT} ל־₪${MAX_PAYMENT_AMOUNT.toLocaleString("he-IL")}.`,
    );
  }
  const paidOn = validIsoDate(text(fields, "paid_on"));
  if (!paidOn) return fail("יש לבחור תאריך תקין.");

  const kind = oneOf<PaymentKind>(
    text(fields, "kind") || PAYMENT_KIND.PAYMENT,
    ALL_PAYMENT_KINDS,
  );
  if (!kind) return fail("סוג הרישום לא תקין.");

  const note = text(fields, "note");
  if (note.length > MAX_PAYMENT_NOTE_LENGTH) {
    return fail(`ההערה ארוכה מדי (עד ${MAX_PAYMENT_NOTE_LENGTH} תווים).`);
  }
  return { ok: true, value: { amount, paidOn, kind, note } };
}
