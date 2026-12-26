import {
  amountField,
  fail,
  text,
  wholeNumber,
  type FormFields,
  type ParseResult,
} from "./form-fields";
import type { BusinessRulesInput } from "./settings";

// Parsers for the settings screen. Bounds are sanity limits (the DB CHECKs are the real guard).

const MAX_DAYS = 365;
const MAX_PRICE = 100_000;
const MAX_RETENTION_MONTHS = 120;
const MAX_REASON_NAME_LENGTH = 60;
const CUTOFF_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function boundedDays(
  fields: FormFields,
  name: string,
  label: string,
): number | string {
  const days = wholeNumber(fields, name);
  if (days === null || days < 0 || days > MAX_DAYS) {
    return `${label} חייב להיות בין 0 ל־${MAX_DAYS}.`;
  }
  return days;
}

/** A price that may be left blank (= "not set"); an invalid or oversized one is an error string. */
function optionalPrice(
  fields: FormFields,
  name: string,
  label: string,
): number | null | string {
  const price = amountField(fields, name);
  if (price === "blank") return null;
  if (price === "invalid" || price > MAX_PRICE) {
    return `${label} חייב להיות סכום בין 0 ל־${MAX_PRICE.toLocaleString("he-IL")}.`;
  }
  return price;
}

export function parseBusinessRulesForm(
  fields: FormFields,
): ParseResult<BusinessRulesInput> {
  const cancellationDays = boundedDays(
    fields,
    "cancellation_days_before",
    "מספר ימי הביטול",
  );
  if (typeof cancellationDays === "string") return fail(cancellationDays);
  const warningDays = boundedDays(
    fields,
    "deadline_warning_days",
    "מספר ימי ההתראה",
  );
  if (typeof warningDays === "string") return fail(warningDays);

  const cutoff = text(fields, "cancellation_cutoff_time");
  if (cutoff !== "" && !CUTOFF_TIME_PATTERN.test(cutoff)) {
    return fail("שעת סיום הביטול צריכה להיות בפורמט HH:MM.");
  }

  const pricePerSeat = optionalPrice(
    fields,
    "default_price_per_seat",
    "המחיר לרשות למקום",
  );
  if (typeof pricePerSeat === "string") return fail(pricePerSeat);
  const pricePerPerson = optionalPrice(
    fields,
    "customer_price_per_person",
    "המחיר ללקוח למשתתף",
  );
  if (typeof pricePerPerson === "string") return fail(pricePerPerson);

  const retentionRaw = text(fields, "booking_retention_months");
  let retentionMonths: number | null = null;
  if (retentionRaw !== "") {
    retentionMonths = wholeNumber(fields, "booking_retention_months");
    if (
      retentionMonths === null ||
      retentionMonths < 1 ||
      retentionMonths > MAX_RETENTION_MONTHS
    ) {
      return fail(
        `תקופת השמירה צריכה להיות בין 1 ל־${MAX_RETENTION_MONTHS} חודשים, או ריקה.`,
      );
    }
  }

  return {
    ok: true,
    value: {
      cancellationDaysBefore: cancellationDays,
      cancellationCutoffTime: cutoff === "" ? null : cutoff,
      deadlineWarningDays: warningDays,
      defaultPricePerSeat: pricePerSeat,
      customerPricePerPerson: pricePerPerson,
      bookingRetentionMonths: retentionMonths,
    },
  };
}

export function parseReasonName(fields: FormFields): ParseResult<string> {
  const name = text(fields, "name");
  if (name === "") return fail("יש להזין שם לסיבה.");
  if (name.length > MAX_REASON_NAME_LENGTH) {
    return fail(`השם ארוך מדי (עד ${MAX_REASON_NAME_LENGTH} תווים).`);
  }
  return { ok: true, value: name };
}
