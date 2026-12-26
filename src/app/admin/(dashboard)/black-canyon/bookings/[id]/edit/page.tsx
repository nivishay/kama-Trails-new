import { notFound } from "next/navigation";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { BookingForm } from "@/components/admin/black-canyon/booking-form";
import { displayIlPhone } from "@/lib/admin/black-canyon/phones";
import { fetchBooking } from "@/lib/admin/black-canyon/queries";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateBookingAction } from "../../../actions";
import { dayPath } from "../../../paths";

export default async function EditBookingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuidLike(id)) notFound();
  const client = await createSupabaseServerClient();
  const booking = await fetchBooking(client, id);
  if (!booking) notFound();

  return (
    <div className="space-y-6">
      <BackLink href={dayPath(booking.tour_date)} label="חזרה ליום" />
      <PageTitle title={<>עריכת הזמנה · {booking.contact_name}</>} />
      <BookingForm
        mode="edit"
        action={updateBookingAction.bind(null, id)}
        initial={{
          day: booking.tour_date,
          contact_name: booking.contact_name,
          phone: displayIlPhone(booking.phone),
          participants: booking.participants,
          seat_status: booking.seat_status,
          payment_status: booking.payment_status,
          price_total: booking.price_total,
          amount_paid: booking.amount_paid,
          source: booking.source,
          notes: booking.notes,
        }}
        submitLabel="שמירת שינויים"
        cancelHref={dayPath(booking.tour_date)}
      />
    </div>
  );
}
