import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { fetchBooking } from "@/lib/admin/black-canyon/queries";
import { SEAT_STATUS } from "@/lib/admin/black-canyon/types";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cancelBookingAction } from "../../../actions";
import { dayPath } from "../../../paths";

export default async function CancelBookingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuidLike(id)) notFound();
  const client = await createSupabaseServerClient();
  const booking = await fetchBooking(client, id);
  if (!booking) notFound();

  const alreadyCancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  const canCancelPartially = booking.participants > 1;
  const suggestedCount = Math.max(1, booking.participants - 1);

  return (
    <div className="space-y-6">
      <Link
        href={dayPath(booking.tour_date) as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה ליום
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">
          ביטול הזמנה · {booking.contact_name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.participants} משתתפים כרגע.
        </p>
      </div>

      {alreadyCancelled ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          ההזמנה הזאת כבר בוטלה.
        </p>
      ) : (
        <ActionForm
          action={cancelBookingAction.bind(null, id)}
          destructive
          submitLabel="רישום ביטול"
          cancelHref={dayPath(booking.tour_date)}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-ink">סוג הביטול</legend>
            {canCancelPartially ? (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="cancel_kind"
                  value="partial"
                  defaultChecked
                />
                ביטול חלקי
              </label>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="cancel_kind"
                value="full"
                defaultChecked={!canCancelPartially}
              />
              ביטול מלא
            </label>
          </fieldset>
          {canCancelPartially ? (
            <Field
              label={`כמות חדשה (כרגע ${booking.participants})`}
              hint="רלוונטי לביטול חלקי בלבד."
            >
              <input
                type="number"
                name="new_participants"
                inputMode="numeric"
                min={1}
                max={booking.participants - 1}
                defaultValue={suggestedCount}
                className={FIELD_CLASS}
              />
            </Field>
          ) : null}
          <p className="text-xs text-muted-foreground">
            הביטול לא מעדכן אוטומטית את המחיר, התשלום או סטטוס התשלום, וגם לא את
            המקומות שאושרו ברשות.
          </p>
        </ActionForm>
      )}
    </div>
  );
}
