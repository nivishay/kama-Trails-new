import { notFound } from "next/navigation";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { referenceLabel } from "@/lib/admin/black-canyon/day-view";
import { fetchReservation } from "@/lib/admin/black-canyon/queries";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cancelByAuthorityAction } from "../../../../../actions";
import { dayPath } from "../../../../../paths";

// A confirmation page (not a JS dialog): cancelling by the authority changes nothing for customers.

export default async function CancelByAuthorityPage({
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
      <BackLink href={dayPath(date)} label="חזרה ליום" />
      <PageTitle
        title="רישום ביטול של הרשות"
        subtitle={
          <>
            {hebrewLongDate(date)} · תיאום{" "}
            {referenceLabel(reservation.reference)}
          </>
        }
      />
      <div className="max-w-lg rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        הרשות ביטלה את התיאום הזה? הרישום מאפס את המקומות שאושרו ברשות לתאריך
        הזה. <b>הזמנות הלקוחות לא משתנות</b> — היום יציג פער, ועדכון הלקוחות
        נשאר פעולה ידנית שלך.
      </div>
      <ActionForm
        action={cancelByAuthorityAction.bind(null, date, id)}
        submitVariant="destructive"
        submitLabel="רישום ביטול"
        cancelHref={dayPath(date)}
      />
    </div>
  );
}
