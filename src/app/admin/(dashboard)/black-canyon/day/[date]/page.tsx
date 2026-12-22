import type { SupabaseClient } from "@supabase/supabase-js";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { AttendanceForm } from "@/components/admin/black-canyon/attendance-form";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { PhoneLink } from "@/components/admin/black-canyon/phone-link";
import { StatCard } from "@/components/admin/black-canyon/stat-card";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { recordAttendanceAction } from "../../actions";
import {
  BLACK_CANYON_ROOT,
  authorityCancelPath,
  calendarPath,
  cancelBookingPath,
  confirmReservationPath,
  editBookingPath,
  newBookingPath,
  newReservationPath,
  reservationPath,
} from "../../paths";
import { statusLabel, summarizeDay } from "@/lib/admin/black-canyon/attention";
import { dayBookings, isCommitted } from "@/lib/admin/black-canyon/capacity";
import {
  activeBookingsCount,
  deadlineLine,
  participantsText,
  pastDayCounts,
  referenceLabel,
  reservationLine,
} from "@/lib/admin/black-canyon/day-view";
import {
  hebrewLongDate,
  hebrewShortDate,
  hebrewWeekday,
} from "@/lib/admin/black-canyon/hebrew-dates";
import {
  formatIsraelDayMonthTime,
  israelTodayIso,
} from "@/lib/admin/black-canyon/iso-dates";
import { selectableReasons } from "@/lib/admin/black-canyon/settings";
import { israelCalendarDate } from "@/lib/format/timezone";
import { validIsoDate } from "@/lib/admin/black-canyon/form-parsing";
import {
  fetchAbsenceReasons,
  type AbsenceReason,
  fetchBusinessRules,
  fetchRecentDayChanges,
  fetchTourDay,
} from "@/lib/admin/black-canyon/queries";
import {
  PAYMENT_STATUS_LABEL,
  RESERVATION_STATUS,
  RESERVATION_STATUS_PILL,
  SEAT_STATUS,
  SEAT_STATUS_LABEL,
  type AuthorityReservationRow,
  type BookingRow,
  type ReservationStatus,
  type TourDayData,
} from "@/lib/admin/black-canyon/types";
import { readFlash } from "../../flash-redirect";

// One tour day: INPA reservations, customer bookings, recent changes, and the actions on them
// (attendance, edit/cancel a booking, add/confirm/cancel a reservation).

/** Confirm / cancel only make sense for an upcoming reservation the authority has not cancelled. */
function canActOnReservation(
  status: ReservationStatus,
  isPast: boolean,
): boolean {
  return !isPast && status !== RESERVATION_STATUS.CANCELLED_BY_AUTHORITY;
}

type BookingViewProps = {
  booking: BookingRow;
  isPast: boolean;
  reasons: AbsenceReason[];
};

/** Attendance on a past day, edit / cancel on an upcoming one, nothing for a cancelled booking. */
function BookingActions({ booking, isPast, reasons }: BookingViewProps) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  // An inquiry never held a seat, so there is no attendance to record (matches pastDayCounts).
  const tracksAttendance = isPast && isCommitted(booking);
  if (tracksAttendance) {
    return (
      <AttendanceForm
        action={recordAttendanceAction.bind(
          null,
          booking.id,
          booking.participants,
        )}
        participants={booking.participants}
        attended={booking.attended_count}
        reasonId={booking.absence_reason_id}
        note={booking.absence_note}
        reasons={selectableReasons(reasons, booking.absence_reason_id)}
      />
    );
  }
  if (cancelled || isPast) return <span>—</span>;
  return (
    <span className="flex flex-wrap gap-x-4">
      <Link
        href={editBookingPath(booking.id)}
        className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
      >
        עריכה
      </Link>
      <Link
        href={cancelBookingPath(booking.id)}
        className="inline-flex min-h-11 items-center font-medium text-red-700 hover:underline"
      >
        ביטול הזמנה
      </Link>
    </span>
  );
}

function BookingRowView({ booking, isPast, reasons }: BookingViewProps) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  return (
    <tr
      className={cn(
        "border-t border-border align-top",
        cancelled && "text-muted-foreground",
      )}
    >
      <td className="px-3 py-3 font-medium">
        <span className={cn(cancelled && "line-through")}>
          {booking.contact_name}
        </span>
      </td>
      <td className="px-3 py-3">
        <PhoneLink phone={booking.phone} />
      </td>
      <td className="px-3 py-3">{participantsText(booking)}</td>
      <td className="px-3 py-3">{SEAT_STATUS_LABEL[booking.seat_status]}</td>
      <td className="px-3 py-3">
        {PAYMENT_STATUS_LABEL[booking.payment_status]}
      </td>
      <td className="px-3 py-3">
        <BookingActions booking={booking} isPast={isPast} reasons={reasons} />
      </td>
    </tr>
  );
}

/** The same booking as a stacked card, for phones: every control in view, no sideways scroll. */
function BookingCard({ booking, isPast, reasons }: BookingViewProps) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  return (
    <li
      className={cn(
        "rounded-lg border border-border p-3 text-sm",
        cancelled && "text-muted-foreground",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <b className={cn("text-ink", cancelled && "line-through")}>
          {booking.contact_name}
        </b>
        <PhoneLink phone={booking.phone} />
      </div>
      <div className="mt-1 text-muted-foreground">
        משתתפים: {participantsText(booking)} ·{" "}
        {SEAT_STATUS_LABEL[booking.seat_status]} ·{" "}
        {PAYMENT_STATUS_LABEL[booking.payment_status]}
      </div>
      <div className="mt-2">
        <BookingActions booking={booking} isPast={isPast} reasons={reasons} />
      </div>
    </li>
  );
}

/**
 * One banner for every authority cancellation on the day (several used to stack up). Red only
 * while customer bookings still need checking; otherwise a quiet note.
 */
function AuthorityCancelBanner({
  reservations,
  bookingsToCheck,
}: {
  reservations: AuthorityReservationRow[];
  bookingsToCheck: number;
}) {
  if (reservations.length === 0) return null;
  const cancelledList = reservations
    .map((reservation) => {
      const seats = reservation.seats_approved ?? reservation.seats_requested;
      const when = reservation.cancelled_at
        ? `, ${hebrewShortDate(israelCalendarDate(reservation.cancelled_at))}`
        : "";
      return `${referenceLabel(reservation.reference)} (${seats} מקומות${when})`;
    })
    .join(" · ");
  const needsCheck = bookingsToCheck > 0;
  return (
    <div
      role={needsCheck ? "alert" : "note"}
      className={cn(
        "rounded-xl border p-4 text-sm",
        needsCheck
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-border bg-muted text-muted-foreground",
      )}
    >
      <b>הרשות ביטלה: {cancelledList}.</b>{" "}
      {needsCheck
        ? `${bookingsToCheck} הזמנות לקוח בתאריך הזה דורשות בדיקה. עדכון הלקוחות נשאר פעולה ידנית שלך.`
        : "אין הזמנות לקוח שדורשות בדיקה."}
    </div>
  );
}

/** Streamed in after the page: it needs the day's row ids, so it would hold everything back. */
async function RecentChanges({
  client,
  day,
}: {
  client: SupabaseClient;
  day: TourDayData;
}) {
  const changes = await fetchRecentDayChanges(client, day);
  return changes.length === 0 ? (
    <p className="mt-3 text-sm text-muted-foreground">אין עדכונים.</p>
  ) : (
    <ul className="mt-3 space-y-2 text-sm">
      {changes.map((entry, index) => (
        <li key={`${entry.changedAt}-${index}`}>
          {entry.text}{" "}
          <small className="text-muted-foreground">
            · {formatIsraelDayMonthTime(entry.changedAt)} · {entry.user}
          </small>
        </li>
      ))}
    </ul>
  );
}

/** A date with no tour day yet: say so and offer the next step instead of a 404. */
function EmptyDay({ date }: { date: string }) {
  return (
    <div className="space-y-6">
      <BackLink href={BLACK_CANYON_ROOT} label="חזרה לסקירה" />
      <h1 className="text-2xl font-bold text-ink">{hebrewLongDate(date)}</h1>
      <div className="rounded-xl border border-border bg-background p-5">
        <p className="text-sm text-muted-foreground">
          אין עדיין תיאום מול הרשות ליום הזה.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={newReservationPath(date)}>הוספת תיאום</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={newBookingPath(date)}>הזמנת לקוח</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

export default async function DayPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!validIsoDate(date)) notFound();

  const client = await createSupabaseServerClient();
  const [day, rules, reasons] = await Promise.all([
    fetchTourDay(client, date),
    fetchBusinessRules(client),
    fetchAbsenceReasons(client),
  ]);
  if (!day) return <EmptyDay date={date} />;

  const today = israelTodayIso();
  const summary = summarizeDay(day, today, rules);
  const pill = statusLabel(summary, today);
  const bookings = dayBookings(day);
  const cancelledReservations = day.reservations.filter(
    (reservation) =>
      reservation.status === RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
  );
  const [year, month] = date.split("-").map(Number);
  const past = pastDayCounts(day);

  return (
    <div className="space-y-6">
      <BackLink href={calendarPath({ year, month })} label="חזרה ללוח השנה" />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title={hebrewLongDate(date)}
          subtitle={<>הנקיק השחור · יום {hebrewWeekday(date)}</>}
        />
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label={pill} />
          {!summary.isPast ? (
            <>
              <Button asChild size="sm">
                <Link href={newBookingPath(date)}>הזמנת לקוח +</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={newReservationPath(date)}>
                  תיאום נוסף ליום הזה +
                </Link>
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <FlashBanner flash={await readFlash()} />

      <AuthorityCancelBanner
        reservations={cancelledReservations}
        bookingsToCheck={activeBookingsCount(day)}
      />

      {summary.isPast ? (
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="מתוכננים" value={past.planned} />
          <StatCard label="הגיעו בפועל" value={past.arrived} />
          <StatCard
            label="לא הגיעו"
            value={past.missing}
            tone={past.planned !== past.arrived ? "amber" : undefined}
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="אושרו ברשות (כל התיאומים)"
            value={summary.approved}
          />
          <StatCard
            label="שמורים ללקוחות"
            value={summary.committed}
            hint={`מתוכם ${summary.committedUnpaid} ללא תשלום`}
          />
          <StatCard
            label={
              summary.balance < 0 ? "חסרים מקומות ברשות" : "יתרה פנויה אצלך"
            }
            value={Math.abs(summary.balance)}
            hint={deadlineLine(summary, rules)}
            tone={summary.balance < 0 ? "red" : "amber"}
          />
        </div>
      )}

      <section className="min-w-0 rounded-xl border border-border bg-background p-5">
        <h2 className="font-bold text-ink">הזמנות לקוחות</h2>
        {bookings.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground md:hidden">
            אין עדיין הזמנות לתאריך הזה.
          </p>
        ) : (
          <ul className="mt-3 space-y-3 md:hidden">
            {bookings.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                isPast={summary.isPast}
                reasons={reasons}
              />
            ))}
          </ul>
        )}
        <div className="mt-3 hidden overflow-x-auto md:block">
          <table className="w-full text-start text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 pb-2 text-start font-medium">לקוח</th>
                <th className="px-3 pb-2 text-start font-medium">טלפון</th>
                <th className="px-3 pb-2 text-start font-medium">משתתפים</th>
                <th className="px-3 pb-2 text-start font-medium">סטטוס מקום</th>
                <th className="px-3 pb-2 text-start font-medium">תשלום</th>
                <th className="px-3 pb-2 text-start font-medium">
                  {summary.isPast ? "נוכחות" : "פעולות"}
                </th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-muted-foreground">
                    אין עדיין הזמנות לתאריך הזה.
                  </td>
                </tr>
              ) : (
                bookings.map((booking) => (
                  <BookingRowView
                    key={booking.id}
                    booking={booking}
                    isPast={summary.isPast}
                    reasons={reasons}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          מקום שמור נכלל בתפוסה גם לפני תשלום. ביטול חלקי מקטין את ההתחייבות
          ללקוחות בלבד ולא את המקומות שאושרו ברשות.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">
            התיאומים מול הרשות ({day.reservations.length})
          </h2>
          {day.reservations.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              אין תיאומים מול הרשות לתאריך הזה.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {day.reservations.map((reservation) => {
                const line = reservationLine(reservation);
                return (
                  <li
                    key={reservation.id}
                    className="rounded-lg border border-border p-3 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-ink">{line.title}</b>
                      <StatusPill
                        label={RESERVATION_STATUS_PILL[reservation.status]}
                      />
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      {line.struckSeats !== null ? (
                        <s>{line.struckSeats}</s>
                      ) : null}{" "}
                      {line.seatsText}
                      {line.changesNote ? ` ${line.changesNote}` : ""}
                      {line.amountDueText ? ` · ${line.amountDueText}` : ""}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-3 text-sm">
                      <Link
                        href={reservationPath(reservation.id)}
                        className="font-medium text-primary hover:underline"
                      >
                        פרטים
                      </Link>
                      {canActOnReservation(
                        reservation.status,
                        summary.isPast,
                      ) ? (
                        <>
                          {reservation.status !==
                          RESERVATION_STATUS.CONFIRMED ? (
                            <Link
                              href={confirmReservationPath(
                                date,
                                reservation.id,
                              )}
                              className="font-medium text-primary hover:underline"
                            >
                              רישום אישור
                            </Link>
                          ) : null}
                          <Link
                            href={authorityCancelPath(date, reservation.id)}
                            className="font-medium text-red-700 hover:underline"
                          >
                            רישום ביטול של הרשות
                          </Link>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            ביטול לקוח וביטול מול הרשות מתועדים בנפרד.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">עדכונים אחרונים</h2>
          <Suspense
            fallback={
              <p className="mt-3 text-sm text-muted-foreground">טוען…</p>
            }
          >
            <RecentChanges client={client} day={day} />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
