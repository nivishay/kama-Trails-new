import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { referenceLabel } from "@/lib/admin/black-canyon/day-view";
import { fetchReservation } from "@/lib/admin/black-canyon/queries";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { confirmReservationAction } from "../../../../../actions";
import { dayPath } from "../../../../../paths";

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

  return (
    <div className="space-y-6">
      <Link
        href={dayPath(date) as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה ליום
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">רישום אישור מהרשות</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {hebrewLongDate(date)} · תיאום {referenceLabel(reservation.reference)}{" "}
          · התבקשו {reservation.seats_requested} מקומות
        </p>
      </div>
      <ActionForm
        action={confirmReservationAction.bind(null, date, id)}
        submitLabel="רישום אישור"
        cancelHref={dayPath(date)}
      >
        <Field label="מקומות שאושרו">
          <input
            type="number"
            name="seats_approved"
            inputMode="numeric"
            min={0}
            defaultValue={reservation.seats_requested}
            required
            className={FIELD_CLASS}
          />
        </Field>
      </ActionForm>
    </div>
  );
}
