import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { cn } from "@/lib/utils";
import { statusLabel, summarizeDay } from "@/lib/admin/black-canyon/attention";
import { dayBookings } from "@/lib/admin/black-canyon/capacity";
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
  parseIsoDate,
} from "@/lib/admin/black-canyon/iso-dates";
import { displayIlPhone } from "@/lib/admin/black-canyon/phones";
import {
  fetchAbsenceReasons,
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

// One tour day: INPA reservations, customer bookings, recent changes. Read-only in this phase —
// the forms (attendance, confirm, cancel, add) arrive with the write UI.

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
  reasonNames,
}: {
  booking: BookingRow;
  isPast: boolean;
  reasonNames: Map<string, string>;
}) {
  const cancelled = booking.seat_status === SEAT_STATUS.CANCELLED;
  const reason = booking.absence_reason_id
    ? reasonNames.get(booking.absence_reason_id)
    : undefined;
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
      {isPast ? (
        <td className="px-3 py-3">
          {cancelled
            ? "—"
            : booking.attended_count === null
              ? "לא נרשם"
              : `הגיעו ${booking.attended_count} מתוך ${booking.participants}`}
          {reason ? (
            <div className="text-xs text-muted-foreground">{reason}</div>
          ) : null}
        </td>
      ) : null}
    </tr>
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
  const reasonNames = new Map(
    reasons.map((reason) => [reason.id, reason.name]),
  );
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
        <StatusPill label={pill} />
      </header>

      {cancelledReservations.map((reservation) => (
        <div
          key={reservation.id}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <b>הרשות ביטלה את תיאום {referenceLabel(reservation.reference)}</b> (
          {reservation.seats_approved ?? reservation.seats_requested} מקומות
          {reservation.cancelled_at
            ? `, ${hebrewShortDate(reservation.cancelled_at.slice(0, 10))}`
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
                  {summary.isPast ? (
                    <th className="px-3 pb-2 text-start font-medium">נוכחות</th>
                  ) : null}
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
                      reasonNames={reasonNames}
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
