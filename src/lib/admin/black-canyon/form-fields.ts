import { parseIsoDate } from "./iso-dates";

// Shared field readers for the form parsers. Pure: they take anything with `get(name)` (FormData
// fits) and never throw — a bad value becomes null or an "invalid" marker the parser words in Hebrew.

export interface FormFields {
  get(name: string): FormDataEntryValue | null;
}

export type ParseResult<Value> =
  { ok: true; value: Value } | { ok: false; error: string };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function text(fields: FormFields, name: string): string {
  return String(fields.get(name) ?? "").trim();
}

const MAX_REFERENCE_LENGTH = 60;
const MAX_NOTE_LENGTH = 200;

function boundedText(
  value: string,
  max: number,
  label: string,
): ParseResult<string> {
  return value.length > max
    ? fail(`${label} ארוכה מדי (עד ${max} תווים).`)
    : { ok: true, value };
}

/** An INPA reference number, as typed. */
export function referenceField(fields: FormFields): ParseResult<string> {
  return boundedText(
    text(fields, "reference"),
    MAX_REFERENCE_LENGTH,
    "האסמכתה",
  );
}

/** A one-line note (absence, payment). */
export function noteField(
  fields: FormFields,
  name: string,
): ParseResult<string> {
  return boundedText(text(fields, name), MAX_NOTE_LENGTH, "ההערה");
}

/** A whole number from the field, or null when it is blank or not a plain integer. */
export function wholeNumber(fields: FormFields, name: string): number | null {
  const raw = text(fields, name);
  if (!/^-?\d+$/.test(raw)) return null;
  return Number(raw);
}

// Far above any real Black Canyon amount, and below the DB's numeric(10,2) limit, so an extra
// zero gets a clear form error instead of a generic database failure.
export const MAX_AMOUNT_SHEKELS = 1_000_000;

/** A shekel amount with up to 2 decimals, 0..MAX_AMOUNT_SHEKELS; "blank" when empty. */
export function amountField(
  fields: FormFields,
  name: string,
): "blank" | number | "invalid" {
  const raw = text(fields, name);
  if (raw === "") return "blank";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "invalid";
  const amount = Number(raw);
  return amount > MAX_AMOUNT_SHEKELS ? "invalid" : amount;
}

export function oneOf<Value extends string>(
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
