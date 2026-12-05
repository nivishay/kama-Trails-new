import Link from "next/link";
import type { Route } from "next";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { FIELD_CLASS } from "@/components/admin/black-canyon/form-field";
import { Button } from "@/components/ui/button";
import {
  bookingFiltersQuery,
  readBookingFilters,
} from "@/lib/admin/black-canyon/booking-filters";
import { customerOpenAmount } from "@/lib/admin/black-canyon/debts";
import { hebrewDateInContext } from "@/lib/admin/black-canyon/hebrew-dates";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { ils } from "@/lib/admin/black-canyon/money";
import { displayIlPhone } from "@/lib/admin/black-canyon/phones";
import {
  fetchBookings,
  type BookingWithDate,
} from "@/lib/admin/black-canyon/queries";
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
  newBookingPath,
} from "../paths";
import { readFlash } from "../flash-redirect";

type SearchParams = Record<string, string | string[] | undefined>;

// Rendering hundreds of rows makes the page tens of thousands of pixels tall on a phone. The
// totals and the CSV export still cover every match; the screen asks for a narrower search.
const MAX_ROWS_SHOWN = 200;

const LINK_CLASS =
  "inline-flex min-h-11 items-center font-medium hover:underline";

interface RowContext {
  today: string;
  currentYear: number;
}

/** Edit always (fixing a payment after the trip is normal); cancel only while it can matter. */
function RowActions({
  booking,
  today,
}: {
  booking: BookingWithDate;
  today: string;
}) {
  const canCancel =
    booking.seat_status !== SEAT_STATUS.CANCELLED && booking.tour_date >= today;
  return (
    <span className="flex flex-wrap gap-x-4">
      <Link
        href={editBookingPath(booking.id) as Route}
        className={`${LINK_CLASS} text-primary`}
      >
        עריכה
      </Link>
      {canCancel ? (
        <Link
          href={cancelBookingPath(booking.id) as Route}
          className={`${LINK_CLASS} text-red-700`}
        >
          ביטול הזמנה
        </Link>
      ) : null}
    </span>
  );
}

function PhoneLink({ phone }: { phone: string }) {
  return (
    <a
      href={`tel:${phone}`}
      dir="ltr"
      className="whitespace-nowrap text-primary hover:underline"
    >
      {displayIlPhone(phone)}
    </a>
  );
}

function SeatPill({ booking }: { booking: BookingWithDate }) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  return (
    <StatusPill
      label={{
        text: SEAT_STATUS_LABEL[booking.seat_status],
        tone: cancelled ? "red" : "grey",
      }}
    />
  );
}

function openText(booking: BookingWithDate): string {
  const open = customerOpenAmount(booking);
  return open === null ? "לא הוזן מחיר" : ils(open);
}

function BookingTableRow({
  booking,
  context,
}: {
  booking: BookingWithDate;
  context: RowContext;
}) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  return (
    <tr className="border-t border-border align-top">
      <td className="px-3 py-3">
        <Link
          href={dayPath(booking.tour_date) as Route}
          className="font-medium whitespace-nowrap text-primary hover:underline"
        >
          {hebrewDateInContext(booking.tour_date, context.currentYear)}
        </Link>
      </td>
      <td className={cancelled ? "px-3 py-3 line-through" : "px-3 py-3"}>
        {booking.contact_name}
      </td>
      <td className="px-3 py-3">
        <PhoneLink phone={booking.phone} />
      </td>
      <td className="px-3 py-3">{booking.participants}</td>
      <td className="px-3 py-3">
        <SeatPill booking={booking} />
      </td>
      <td className="px-3 py-3">
        {PAYMENT_STATUS_LABEL[booking.payment_status]}
      </td>
      <td className="px-3 py-3">{openText(booking)}</td>
      <td className="px-3 py-1">
        <RowActions booking={booking} today={context.today} />
      </td>
    </tr>
  );
}

function BookingCard({
  booking,
  context,
}: {
  booking: BookingWithDate;
  context: RowContext;
}) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  return (
    <li className="rounded-xl border border-border bg-background p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <b className={cancelled ? "text-ink line-through" : "text-ink"}>
          {booking.contact_name}
        </b>
        <SeatPill booking={booking} />
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-muted-foreground">
        <Link
          href={dayPath(booking.tour_date) as Route}
          className="font-medium text-primary hover:underline"
        >
          {hebrewDateInContext(booking.tour_date, context.currentYear)}
        </Link>
        <PhoneLink phone={booking.phone} />
        <span>משתתפים: {booking.participants}</span>
      </div>
      <div className="mt-1 text-muted-foreground">
        {PAYMENT_STATUS_LABEL[booking.payment_status]} · יתרה:{" "}
        {openText(booking)}
      </div>
      <RowActions booking={booking} today={context.today} />
    </li>
  );
}

const TABLE_HEADINGS = [
  "תאריך",
  "לקוח",
  "טלפון",
  "משתתפים",
  "סטטוס",
  "תשלום",
  "יתרה",
  "פעולות",
];

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const filters = readBookingFilters(await searchParams);
  const { search, seatStatus, upcomingOnly } = filters;

  const client = await createSupabaseServerClient();
  const today = israelTodayIso();
  const context: RowContext = { today, currentYear: Number(today.slice(0, 4)) };
  const bookings = await fetchBookings(client, {
    search,
    seatStatus,
    fromDate: upcomingOnly ? today : undefined,
  });
  const shown = bookings.slice(0, MAX_ROWS_SHOWN);
  const committedPeople = bookings
    .filter((booking) => COMMITTED_SEAT_STATUSES.includes(booking.seat_status))
    .reduce((total, booking) => total + booking.participants, 0);

  return (
    <div className="space-y-6">
      <FlashBanner flash={await readFlash()} />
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
        <select
          name="range"
          defaultValue={upcomingOnly ? "" : "all"}
          aria-label="טווח תאריכים"
          className={`${FIELD_CLASS} max-w-44`}
        >
          <option value="">מהיום והלאה</option>
          <option value="all">כל התאריכים</option>
        </select>
        <Button type="submit" variant="outline">
          סינון
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">
          {bookings.length} הזמנות · {committedPeople} אנשים שמורים
        </p>
        <p className="flex flex-wrap gap-x-4">
          <Link
            href={bookingsPath() as Route}
            className={`${LINK_CLASS} text-muted-foreground`}
          >
            נקה סינון
          </Link>
          <a
            href={exportBookingsPath(bookingFiltersQuery(filters))}
            title="הקובץ מכיל פרטים אישיים של לקוחות"
            className={`${LINK_CLASS} text-primary`}
          >
            ייצוא לאקסל (CSV)
          </a>
        </p>
      </div>

      {bookings.length > shown.length ? (
        <p role="note" className="rounded-lg bg-muted px-3 py-2 text-sm">
          מוצגות {shown.length} הראשונות מתוך {bookings.length}. צמצמו בחיפוש או
          בסינון; הייצוא כולל את כולן.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <p className="rounded-xl border border-border bg-background px-4 py-6 text-sm text-muted-foreground">
          לא נמצאו הזמנות.
        </p>
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {shown.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                context={context}
              />
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-background md:block">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  {TABLE_HEADINGS.map((heading) => (
                    <th
                      key={heading}
                      className="px-3 py-3 text-start font-medium"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((booking) => (
                  <BookingTableRow
                    key={booking.id}
                    booking={booking}
                    context={context}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
