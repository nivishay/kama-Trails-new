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

/** A whole number from the field, or null when it is blank or not a plain integer. */
export function wholeNumber(fields: FormFields, name: string): number | null {
  const raw = text(fields, name);
  if (!/^-?\d+$/.test(raw)) return null;
  return Number(raw);
}

/** A non-negative amount (ILS) with up to two decimals. */
export function amountField(
  fields: FormFields,
  name: string,
): "blank" | number | "invalid" {
  const raw = text(fields, name);
  if (raw === "") return "blank";
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "invalid";
  return Number(raw);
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
