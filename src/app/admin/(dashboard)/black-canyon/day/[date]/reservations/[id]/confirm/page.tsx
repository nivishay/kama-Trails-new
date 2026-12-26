import { notFound } from "next/navigation";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { NumberField } from "@/components/admin/black-canyon/form-field";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { referenceLabel } from "@/lib/admin/black-canyon/day-view";
import { fetchReservation } from "@/lib/admin/black-canyon/queries";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { confirmReservationAction } from "../../../../../actions";
import { dayPath } from "../../../../../paths";
import { RESERVATION_STATUS } from "@/lib/admin/black-canyon/types";

// A stale link or the back button must not offer a confirm the database will refuse.
const CONFIRM_REFUSALS: Partial<Record<string, string>> = {
  [RESERVATION_STATUS.CONFIRMED]:
    "התיאום כבר אושר. לשינוי מספר המקומות רשמו שינוי מול הרשות בעמוד פרטי התיאום.",
  [RESERVATION_STATUS.CANCELLED_BY_AUTHORITY]:
    "התיאום בוטל על ידי הרשות ולא ניתן לאשר אותו.",
  [RESERVATION_STATUS.CANCELLED_BY_US]:
    "התיאום בוטל לבקשתכם. לבקשה חדשה הוסיפו תיאום חדש.",
};

export default async function ConfirmReservationPage({
  params,
}: {
  params: Promise<{ date: string; id: string }>;
}) {
  const { date, id } = await params;
  if (!isUuidLike(id)) notFound();
  const client = await createSupabaseServerClient();
  const reservation = await fetchReservation(client, id);
  if (!reservation || reservation.tour_date !== date) notFound();
  const refusal = CONFIRM_REFUSALS[reservation.status];

  return (
    <div className="space-y-6">
      <BackLink href={dayPath(date)} label="חזרה ליום" />
      <PageTitle
        title="רישום אישור מהרשות"
        subtitle={
          <>
            {hebrewLongDate(date)} · תיאום{" "}
            {referenceLabel(reservation.reference)} · התבקשו{" "}
            {reservation.seats_requested} מקומות
          </>
        }
      />
      {refusal ? (
        <p
          role="alert"
          className="rounded-xl border border-border bg-muted p-4 text-sm"
        >
          {refusal}
        </p>
      ) : (
        <ActionForm
          action={confirmReservationAction.bind(null, date, id)}
          submitLabel="רישום אישור"
          cancelHref={dayPath(date)}
        >
          <NumberField
            label="מקומות שאושרו"
            name="seats_approved"
            min={0}
            defaultValue={reservation.seats_requested}
            required
          />
        </ActionForm>
      )}
    </div>
  );
}
