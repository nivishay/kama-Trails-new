import { notFound } from "next/navigation";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import {
  AmountField,
  InputField,
  NumberField,
  SelectField,
} from "@/components/admin/black-canyon/form-field";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { validIsoDate } from "@/lib/admin/black-canyon/form-parsing";
import { fetchTourDay } from "@/lib/admin/black-canyon/queries";
import {
  RESERVATION_STATUS,
  RESERVATION_STATUS_LABEL,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addReservationAction } from "../../../../actions";
import { calendarPath, dayPath } from "../../../../paths";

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
  const backHref = day ? dayPath(date) : calendarPath();
  const isSupplement = (day?.reservations.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <BackLink href={backHref} label="חזרה" />
      <PageTitle
        title={isSupplement ? "תוספת תיאום" : "תיאום חדש ברשות"}
        subtitle={hebrewLongDate(date)}
      />
      <ActionForm
        action={addReservationAction.bind(null, date)}
        submitLabel="הוספת תיאום"
        cancelHref={backHref}
      >
        <NumberField
          label="מספר מקומות"
          name="seats"
          min={1}
          defaultValue={DEFAULT_SEATS}
          required
        />
        <SelectField
          label="סטטוס"
          name="status"
          defaultValue={RESERVATION_STATUS.CONFIRMED}
          options={FORM_STATUSES}
        />
        <InputField
          label="אסמכתה"
          hint="אופציונלי."
          type="text"
          name="reference"
          maxLength={60}
        />
        <AmountField
          label="סכום לתשלום לרשות (₪)"
          hint="אם ריק, יחושב לפי המחיר למקום שבהגדרות (אם הוגדר)."
          name="amount_due"
        />
      </ActionForm>
    </div>
  );
}
