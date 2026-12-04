import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { validIsoDate } from "@/lib/admin/black-canyon/form-parsing";
import { fetchTourDay } from "@/lib/admin/black-canyon/queries";
import {
  RESERVATION_STATUS,
  RESERVATION_STATUS_LABEL,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addReservationAction } from "../../../../actions";
import { BLACK_CANYON_ROOT, dayPath } from "../../../../paths";

const DEFAULT_SEATS = 4;
const FORM_STATUSES = [
  [RESERVATION_STATUS.CONFIRMED, "אושר ברשות"],
  [RESERVATION_STATUS.SUBMITTED, "הוגש, ממתין לאישור"],
  [RESERVATION_STATUS.NOT_SUBMITTED, RESERVATION_STATUS_LABEL.not_submitted],
] as const;

export default async function NewReservationPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!validIsoDate(date)) notFound();

  const client = await createSupabaseServerClient();
  const day = await fetchTourDay(client, date);
  const isSupplement = (day?.reservations.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <Link
        href={(day ? dayPath(date) : `${BLACK_CANYON_ROOT}/calendar`) as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">
          {isSupplement ? "תוספת תיאום" : "תיאום חדש ברשות"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {hebrewLongDate(date)}
        </p>
      </div>
      <ActionForm
        action={addReservationAction.bind(null, date)}
        submitLabel="הוספת תיאום"
        cancelHref={day ? dayPath(date) : `${BLACK_CANYON_ROOT}/calendar`}
      >
        <Field label="מספר מקומות">
          <input
            type="number"
            name="seats"
            inputMode="numeric"
            min={1}
            defaultValue={DEFAULT_SEATS}
            required
            className={FIELD_CLASS}
          />
        </Field>
        <Field label="סטטוס">
          <select
            name="status"
            defaultValue={RESERVATION_STATUS.CONFIRMED}
            className={FIELD_CLASS}
          >
            {FORM_STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="אסמכתה" hint="אופציונלי.">
          <input
            type="text"
            name="reference"
            maxLength={60}
            className={FIELD_CLASS}
          />
        </Field>
        <Field
          label="סכום לתשלום לרשות (₪)"
          hint="אם ריק, יחושב לפי המחיר למקום שבהגדרות (אם הוגדר)."
        >
          <input
            type="text"
            name="amount_due"
            inputMode="decimal"
            className={FIELD_CLASS}
          />
        </Field>
      </ActionForm>
    </div>
  );
}
