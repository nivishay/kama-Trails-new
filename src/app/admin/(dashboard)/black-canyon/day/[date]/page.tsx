import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AttendanceForm } from "@/components/admin/black-canyon/attendance-form";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { recordAttendanceAction } from "../../actions";
import {
  BLACK_CANYON_ROOT,
  authorityCancelPath,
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
  israelDateOfInstant,
  israelTodayIso,
  parseIsoDate,
} from "@/lib/admin/black-canyon/iso-dates";
import { selectableReasons } from "@/lib/admin/black-canyon/settings";
import { displayIlPhone } from "@/lib/admin/black-canyon/phones";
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
  RESERVATION_STATUS_LABEL,
  SEAT_STATUS,
  SEAT_STATUS_LABEL,
  type AuthorityReservationRow,
  type BookingRow,
  type ReservationStatus,
  type StatusLabel,
} from "@/lib/admin/black-canyon/types";
import { readFlash } from "../../flash-redirect";

// One tour day: INPA reservations, customer bookings, recent changes, and the actions on them
// (attendance, edit/cancel a booking, add/confirm/cancel a reservation).

const RESERVATION_PILL: Record<ReservationStatus, StatusLabel> = {
  not_submitted: { text: RESERVATION_STATUS_LABEL.not_submitted, tone: "grey" },
  submitted: { text: RESERVATION_STATUS_LABEL.submitted, tone: "grey" },
  confirmed: { text: RESERVATION_STATUS_LABEL.confirmed, tone: "ok" },
  rejected: { text: RESERVATION_STATUS_LABEL.rejected, tone: "red" },
  cancelled_by_authority: {
    text: RESERVATION_STATUS_LABEL.cancelled_by_authority,
    tone: "red",
  },
};

/** Confirm / cancel only make sense for an upcoming reservation the authority has not cancelled. */
function canActOnReservation(
  status: ReservationStatus,
  isPast: boolean,
): boolean {
  return !isPast && status !== RESERVATION_STATUS.CANCELLED_BY_AUTHORITY;
}

function SummaryCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  tone?: "amber" | "red";
}) {
  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        tone === "red" && "border-red-200 bg-red-50",
        tone === "amber" && "border-amber-200 bg-amber-50",
        !tone && "border-border bg-background",
      )}
    >
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-2 text-3xl font-bold text-ink">{value}</div>
      {hint ? (
        <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
      ) : null}
    </div>
  );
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
        href={editBookingPath(booking.id) as Route}
        className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
      >
        עריכה
      </Link>
      <Link
        href={cancelBookingPath(booking.id) as Route}
        className="inline-flex min-h-11 items-center font-medium text-red-700 hover:underline"
      >
        ביטול הזמנה
      </Link>
    </span>
  );
}

/** Tap-to-call: the obvious thing to do with a customer's number in the field. */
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
        ? `, ${hebrewShortDate(israelDateOfInstant(reservation.cancelled_at))}`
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

/** A date with no tour day yet: say so and offer the next step instead of a 404. */
function EmptyDay({ date }: { date: string }) {
  return (
    <div className="space-y-6">
      <Link
        href={BLACK_CANYON_ROOT as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה לסקירה
      </Link>
      <h1 className="text-2xl font-bold text-ink">{hebrewLongDate(date)}</h1>
      <div className="rounded-xl border border-border bg-background p-5">
        <p className="text-sm text-muted-foreground">
          אין עדיין תיאום מול הרשות ליום הזה.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={newReservationPath(date) as Route}>הוספת תיאום</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={newBookingPath(date) as Route}>הזמנת לקוח</Link>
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
  try {
    parseIsoDate(date);
  } catch {
    notFound();
  }

  const client = await createSupabaseServerClient();
  const day = await fetchTourDay(client, date);
  if (!day) return <EmptyDay date={date} />;

  const today = israelTodayIso();
  const [rules, reasons, changes] = await Promise.all([
    fetchBusinessRules(client),
    fetchAbsenceReasons(client),
    fetchRecentDayChanges(client, day),
  ]);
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
      <Link
        href={`/admin/black-canyon/calendar/${year}/${month}` as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה ללוח השנה
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            {hebrewLongDate(date)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            הנקיק השחור · יום {hebrewWeekday(date)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label={pill} />
          {!summary.isPast ? (
            <>
              <Button asChild size="sm">
                <Link href={newBookingPath(date) as Route}>הזמנת לקוח +</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={newReservationPath(date) as Route}>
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
          <SummaryCard label="מתוכננים" value={past.planned} />
          <SummaryCard label="הגיעו בפועל" value={past.arrived} />
          <SummaryCard
            label="לא הגיעו"
            value={past.missing}
            tone={past.planned !== past.arrived ? "amber" : undefined}
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryCard
            label="אושרו ברשות (כל התיאומים)"
            value={summary.approved}
          />
          <SummaryCard
            label="שמורים ללקוחות"
            value={summary.committed}
            hint={`מתוכם ${summary.committedUnpaid} ללא תשלום`}
          />
          <SummaryCard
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

      <div className="grid gap-4 lg:grid-cols-2">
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
                        label={RESERVATION_PILL[reservation.status]}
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
                        href={reservationPath(reservation.id) as Route}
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
                              href={
                                confirmReservationPath(
                                  date,
                                  reservation.id,
                                ) as Route
                              }
                              className="font-medium text-primary hover:underline"
                            >
                              רישום אישור
                            </Link>
                          ) : null}
                          <Link
                            href={
                              authorityCancelPath(date, reservation.id) as Route
                            }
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
          {changes.length === 0 ? (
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
          )}
        </section>
      </div>
    </div>
  );
}
