import { MIN_PHONE_DIGITS, phoneDigitCount } from "./phones";

// Friendly Hebrew validation for forms. The database (and its RPCs) remain the authority; these
// only produce a message before the round trip. Each returns an error message, or null when valid.

/** New participant count after a partial cancellation: 1 ≤ new < current. */
export function validatePartialCancelCount(
  current: number,
  requested: number,
): string | null {
  const valid =
    Number.isInteger(requested) && requested >= 1 && requested < current;
  return valid ? null : `הכמות החדשה צריכה להיות בין 1 ל־${current - 1}.`;
}

/** Number who actually came: 0 ≤ attended ≤ participants. */
export function validateAttendedCount(
  participants: number,
  attended: number,
): string | null {
  const valid =
    Number.isInteger(attended) && attended >= 0 && attended <= participants;
  return valid ? null : `מספר המגיעים צריך להיות בין 0 ל־${participants}.`;
}

/** A normalized phone must have at least 9 digits. */
export function validatePhone(normalized: string): string | null {
  return phoneDigitCount(normalized) >= MIN_PHONE_DIGITS
    ? null
    : "מספר הטלפון קצר מדי.";
}
