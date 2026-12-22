import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { BookingForm } from "@/components/admin/black-canyon/booking-form";
import { NEW_BOOKING_DEFAULTS } from "@/components/admin/black-canyon/booking-form-values";
import { validIsoDate } from "@/lib/admin/black-canyon/form-parsing";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { createBookingAction } from "../../actions";
import { bookingsPath } from "../../paths";

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const day = (date && validIsoDate(date)) || israelTodayIso();

  return (
    <div className="space-y-6">
      <BackLink href={bookingsPath()} label="חזרה להזמנות" />
      <PageTitle title="הזמנה חדשה" />
      <BookingForm
        mode="new"
        action={createBookingAction}
        initial={{ ...NEW_BOOKING_DEFAULTS, day }}
        submitLabel="שמירת הזמנה"
        cancelHref={bookingsPath()}
      />
    </div>
  );
}
