// Israeli phone numbers: one stored form, one display form, one search form.
//
// Deliberately NOT src/lib/leads/phone.ts: that one is mobile-only / E.164-without-plus for
// WhatsApp, while these bookings may be landlines.

const ISRAEL_COUNTRY_CODE = "972";
const INTERNATIONAL_PREFIX = "00";
const LOCAL_LENGTHS_WITH_TRUNK_ZERO = [9, 10];
const MOBILE_LOCAL_LENGTH = 10;
const LANDLINE_LOCAL_LENGTH = 9;
/** A normalized number shorter than this is rejected by the booking form. */
export const MIN_PHONE_DIGITS = 9;

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * "050-000-0101", "0500000101", "+972 50 000 0101", "+972 050…", "00972 50…" → "+972500000101".
 * Numbers that don't look Israeli are kept as digits (with a leading "+" if one was given).
 */
export function normalizeIlPhone(raw: string): string {
  let digits = digitsOnly(raw ?? "");
  // "00972…" is the dial-out form of "+972…".
  const dialledOut = digits.startsWith(INTERNATIONAL_PREFIX);
  if (dialledOut) digits = digits.slice(INTERNATIONAL_PREFIX.length);
  if (digits.startsWith(ISRAEL_COUNTRY_CODE)) {
    // "+972 050…" / "+972 (0)50…": drop the trunk zero, or the same number is stored twice.
    const local = digits.slice(ISRAEL_COUNTRY_CODE.length).replace(/^0/, "");
    return `+${ISRAEL_COUNTRY_CODE}${local}`;
  }
  if (dialledOut) return `+${digits}`;
  if (
    digits.startsWith("0") &&
    LOCAL_LENGTHS_WITH_TRUNK_ZERO.includes(digits.length)
  ) {
    return `+${ISRAEL_COUNTRY_CODE}${digits.slice(1)}`;
  }
  if ((raw ?? "").trim().startsWith("+")) return `+${digits}`;
  return digits;
}

/** "+972500000101" → "050-000-0101". Other formats are returned unchanged. */
export function displayIlPhone(stored: string): string {
  if (!stored.startsWith(`+${ISRAEL_COUNTRY_CODE}`)) return stored;
  const local = `0${stored.slice(ISRAEL_COUNTRY_CODE.length + 1)}`;
  if (local.length === MOBILE_LOCAL_LENGTH) {
    return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  }
  if (local.length === LANDLINE_LOCAL_LENGTH) {
    return `${local.slice(0, 2)}-${local.slice(2, 5)}-${local.slice(5)}`;
  }
  return stored;
}

/** Digits to match against stored numbers; a leading 0 is dropped so "050…" finds "+97250…". */
export function phoneSearchDigits(query: string): string {
  let digits = digitsOnly(query);
  if (digits.startsWith(ISRAEL_COUNTRY_CODE))
    digits = digits.slice(ISRAEL_COUNTRY_CODE.length);
  return digits.replace(/^0+/, "");
}

/** Digit count of a normalized number, for the "too short" form rule. */
export function phoneDigitCount(normalized: string): number {
  return digitsOnly(normalized).length;
}
