import Link from "next/link";
import type { Route } from "next";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { ErrorBanner } from "@/components/admin/black-canyon/error-banner";
import { NoticeBanner } from "@/components/admin/black-canyon/notice-banner";
import { FIELD_CLASS } from "@/components/admin/black-canyon/form-field";
import { Button } from "@/components/ui/button";
import {
  bookingFiltersQuery,
  readBookingFilters,
} from "@/lib/admin/black-canyon/booking-filters";
import { customerOpenAmount } from "@/lib/admin/black-canyon/debts";
import { hebrewShortDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { ils } from "@/lib/admin/black-canyon/money";
import { displayIlPhone } from "@/lib/admin/black-canyon/phones";
import { fetchBookings } from "@/lib/admin/black-canyon/queries";
import {
  COMMITTED_SEAT_STATUSES,
  PAYMENT_STATUS_LABEL,
  SEAT_STATUS,
  SEAT_STATUS_LABEL,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  bookingsPath,
  cancelBookingPath,
  dayPath,
  editBookingPath,
  exportBookingsPath,
  readError,
  newBookingPath,
  readNotice,
} from "../paths";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const filters = readBookingFilters(params);
  const { search, seatStatus, upcomingOnly } = filters;

  const client = await createSupabaseServerClient();
  const today = israelTodayIso();
  const bookings = await fetchBookings(client, {
    search,
    seatStatus,
    fromDate: upcomingOnly ? today : undefined,
  });
  const committedPeople = bookings
    .filter((booking) => COMMITTED_SEAT_STATUSES.includes(booking.seat_status))
    .reduce((total, booking) => total + booking.participants, 0);

  return (
    <div className="space-y-6">
      <NoticeBanner message={readNotice(params)} />
      <ErrorBanner message={readError(params)} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">הזמנות</h1>
        <Button asChild>
          <Link href={newBookingPath() as Route}>הזמנה חדשה +</Link>
        </Button>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <input
          type="search"
          name="q"
          defaultValue={search}
          placeholder="חיפוש לפי שם או טלפון"
          aria-label="חיפוש"
          className={`${FIELD_CLASS} max-w-xs`}
        />
        <select
          name="status"
          defaultValue={seatStatus ?? ""}
          aria-label="סטטוס מקום"
          className={`${FIELD_CLASS} max-w-44`}
        >
          <option value="">כל הסטטוסים</option>
          {Object.values(SEAT_STATUS).map((status) => (
            <option key={status} value={status}>
              {SEAT_STATUS_LABEL[status]}
            </option>
          ))}
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="upcoming"
            value="1"
            defaultChecked={upcomingOnly}
          />
          קרובות בלבד
        </label>
        <Button type="submit" variant="outline" size="sm">
          סינון
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        {bookings.length} הזמנות · {committedPeople} אנשים שמורים
      </p>

      <div className="overflow-x-auto rounded-xl border border-border bg-background">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              {[
                "תאריך",
                "לקוח",
                "טלפון",
                "משתתפים",
                "סטטוס",
                "תשלום",
                "יתרה",
                "",
              ].map((heading) => (
                <th key={heading} className="px-3 py-3 text-start font-medium">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bookings.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-muted-foreground">
                  לא נמצאו הזמנות.
                </td>
              </tr>
            ) : (
              bookings.map((booking) => {
                const open = customerOpenAmount(booking);
                const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
                return (
                  <tr key={booking.id} className="border-t border-border">
                    <td className="px-3 py-3">
                      <Link
                        href={dayPath(booking.tour_date) as Route}
                        className="font-medium text-primary hover:underline"
                      >
                        {hebrewShortDate(booking.tour_date)}
                      </Link>
                    </td>
                    <td
                      className={
                        cancelled ? "px-3 py-3 line-through" : "px-3 py-3"
                      }
                    >
                      {booking.contact_name}
                    </td>
                    <td className="px-3 py-3" dir="ltr">
                      <span className="whitespace-nowrap">
                        {displayIlPhone(booking.phone)}
                      </span>
                    </td>
                    <td className="px-3 py-3">{booking.participants}</td>
                    <td className="px-3 py-3">
                      <StatusPill
                        label={{
                          text: SEAT_STATUS_LABEL[booking.seat_status],
                          tone: cancelled ? "red" : "grey",
                        }}
                      />
                    </td>
                    <td className="px-3 py-3">
                      {PAYMENT_STATUS_LABEL[booking.payment_status]}
                    </td>
                    <td className="px-3 py-3">
                      {open === null ? "לא הוזן מחיר" : ils(open)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <Link
                        href={editBookingPath(booking.id) as Route}
                        className="text-primary hover:underline"
                      >
                        עריכה
                      </Link>
                      {!cancelled ? (
                        <>
                          {" · "}
                          <Link
                            href={cancelBookingPath(booking.id) as Route}
                            className="text-red-700 hover:underline"
                          >
                            ביטול
                          </Link>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        <Link href={bookingsPath() as Route} className="hover:underline">
          נקה סינון
        </Link>
        {" · "}
        <a
          href={exportBookingsPath(bookingFiltersQuery(filters))}
          title="הקובץ מכיל פרטים אישיים של לקוחות"
          className="hover:underline"
        >
          ייצוא רשימה
        </a>
      </p>
    </div>
  );
}
