import Link from "next/link";
import type { Route } from "next";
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
      <Link
        href={bookingsPath() as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה להזמנות
      </Link>
      <h1 className="text-2xl font-bold text-ink">הזמנה חדשה</h1>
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
