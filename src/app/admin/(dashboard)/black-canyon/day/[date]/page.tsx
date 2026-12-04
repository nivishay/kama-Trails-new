import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AttendanceForm } from "@/components/admin/black-canyon/attendance-form";
import { NoticeBanner } from "@/components/admin/black-canyon/notice-banner";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { recordAttendanceAction } from "../../actions";
import {
  authorityCancelPath,
  cancelBookingPath,
  confirmReservationPath,
  editBookingPath,
  newBookingPath,
  newReservationPath,
  readNotice,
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
  type BookingRow,
  type ReservationStatus,
  type StatusLabel,
} from "@/lib/admin/black-canyon/types";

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

function BookingRowView({
  booking,
  isPast,
  reasons,
}: {
  booking: BookingRow;
  isPast: boolean;
  reasons: AbsenceReason[];
}) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  // An inquiry never held a seat, so there is no attendance to record (matches pastDayCounts).
  const tracksAttendance = isPast && isCommitted(booking);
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
      <td className="px-3 py-3" dir="ltr">
        <span className="whitespace-nowrap">
          {displayIlPhone(booking.phone)}
        </span>
      </td>
      <td className="px-3 py-3">{participantsText(booking)}</td>
      <td className="px-3 py-3">{SEAT_STATUS_LABEL[booking.seat_status]}</td>
      <td className="px-3 py-3">
        {PAYMENT_STATUS_LABEL[booking.payment_status]}
      </td>
      <td className={cn("px-3 py-3", tracksAttendance && "min-w-64")}>
        {cancelled || (isPast && !tracksAttendance) ? (
          "—"
        ) : tracksAttendance ? (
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
        ) : (
          <span className="whitespace-nowrap">
            <Link
              href={editBookingPath(booking.id) as Route}
              className="text-primary hover:underline"
            >
              עריכה
            </Link>
            {" · "}
            <Link
              href={cancelBookingPath(booking.id) as Route}
              className="text-red-700 hover:underline"
            >
              ביטול
            </Link>
          </span>
        )}
      </td>
    </tr>
  );
}

export default async function DayPage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { date } = await params;
  const notice = readNotice(await searchParams);
  try {
    parseIsoDate(date);
  } catch {
    notFound();
  }

  const client = await createSupabaseServerClient();
  const day = await fetchTourDay(client, date);
  if (!day) notFound();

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

      <NoticeBanner message={notice} />

      {cancelledReservations.map((reservation) => (
        <div
          key={reservation.id}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <b>הרשות ביטלה את תיאום {referenceLabel(reservation.reference)}</b> (
          {reservation.seats_approved ?? reservation.seats_requested} מקומות
          {reservation.cancelled_at
            ? `, ${hebrewShortDate(israelDateOfInstant(reservation.cancelled_at))}`
            : ""}
          ). {activeBookingsCount(day)} הזמנות לקוח בתאריך הזה דורשות בדיקה.
          עדכון הלקוחות נשאר פעולה ידנית שלך.
        </div>
      ))}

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

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="min-w-0 rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">הזמנות לקוחות</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-start text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 pb-2 text-start font-medium">לקוח</th>
                  <th className="px-3 pb-2 text-start font-medium">טלפון</th>
                  <th className="px-3 pb-2 text-start font-medium">משתתפים</th>
                  <th className="px-3 pb-2 text-start font-medium">
                    סטטוס מקום
                  </th>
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

        <div className="space-y-4">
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
                                authorityCancelPath(
                                  date,
                                  reservation.id,
                                ) as Route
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
                      · {formatIsraelDayMonthTime(entry.changedAt)} ·{" "}
                      {entry.user}
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
