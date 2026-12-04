import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { ErrorBanner } from "@/components/admin/black-canyon/error-banner";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { NoticeBanner } from "@/components/admin/black-canyon/notice-banner";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { Button } from "@/components/ui/button";
import { approvedSeats } from "@/lib/admin/black-canyon/capacity";
import { paidToAuthority } from "@/lib/admin/black-canyon/debts";
import { referenceLabel } from "@/lib/admin/black-canyon/day-view";
import { hebrewLongDate } from "@/lib/admin/black-canyon/hebrew-dates";
import { isUuidLike } from "@/lib/admin/black-canyon/ids";
import { ils } from "@/lib/admin/black-canyon/money";
import { fetchReservation } from "@/lib/admin/black-canyon/queries";
import {
  CHANGE_KIND,
  CHANGE_KIND_LABEL,
  CHANGE_STATUS,
  CHANGE_STATUS_LABEL,
  PAYMENT_KIND_LABEL,
  RESERVATION_KIND_LABEL,
  RESERVATION_STATUS,
  RESERVATION_STATUS_LABEL,
  type StatusLabel,
  type Tone,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  addChangeAction,
  decideChangeAction,
  updateReservationAction,
} from "../../actions-authority";
import { dayPath, debtsPath, readError, readNotice } from "../../paths";

const STATUS_TONE: Record<string, Tone> = {
  confirmed: "ok",
  rejected: "red",
  cancelled_by_authority: "red",
};

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold text-ink">{value}</div>
    </div>
  );
}

export default async function ReservationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  if (!isUuidLike(id)) notFound();

  const client = await createSupabaseServerClient();
  const reservation = await fetchReservation(client, id);
  if (!reservation) notFound();

  const approved = approvedSeats(reservation);
  const paid = paidToAuthority(reservation.payments);
  const pill: StatusLabel = {
    text: RESERVATION_STATUS_LABEL[reservation.status],
    tone: STATUS_TONE[reservation.status] ?? "grey",
  };
  const changesAllowed = reservation.status === RESERVATION_STATUS.CONFIRMED;
  const seatsLocked =
    reservation.status === RESERVATION_STATUS.CONFIRMED ||
    reservation.status === RESERVATION_STATUS.CANCELLED_BY_AUTHORITY;

  return (
    <div className="space-y-6">
      <Link
        href={dayPath(reservation.tour_date) as Route}
        className="text-sm font-medium text-primary hover:underline"
      >
        → חזרה ליום
      </Link>
      <NoticeBanner message={readNotice(query)} />
      <ErrorBanner message={readError(query)} />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">
            {RESERVATION_KIND_LABEL[reservation.kind]} ·{" "}
            {referenceLabel(reservation.reference)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {hebrewLongDate(reservation.tour_date)}
          </p>
        </div>
        <StatusPill label={pill} />
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryItem
          label="התבקשו"
          value={String(reservation.seats_requested)}
        />
        <SummaryItem label="מקומות מאושרים כעת" value={String(approved)} />
        <SummaryItem
          label="לתשלום"
          value={
            reservation.amount_due === null
              ? "לא הוזן"
              : ils(reservation.amount_due)
          }
        />
        <SummaryItem label="שולם" value={ils(paid)} />
      </div>
      <p className="text-xs text-muted-foreground">
        רק שינוי שאושר משנה את מספר המקומות המאושרים. שינוי שהתבקש או נדחה לא
        משפיע.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">פרטי התיאום</h2>
          <ActionForm
            action={updateReservationAction.bind(null, id)}
            submitLabel="שמירה"
            className="mt-3 space-y-4"
          >
            <Field label="אסמכתה">
              <input
                type="text"
                name="reference"
                maxLength={60}
                defaultValue={reservation.reference}
                className={FIELD_CLASS}
              />
            </Field>
            <Field
              label="מקומות שהתבקשו"
              hint={
                seatsLocked
                  ? "לשינוי הכמות אחרי אישור השתמשו ב״שינוי תיאום״."
                  : undefined
              }
            >
              <input
                type="number"
                name="seats_requested"
                inputMode="numeric"
                min={1}
                required
                readOnly={seatsLocked}
                defaultValue={reservation.seats_requested}
                className={`${FIELD_CLASS} ${seatsLocked ? "bg-muted" : ""}`}
              />
            </Field>
            <Field label="סכום לתשלום לרשות (₪)" hint="ריק = לא הוזן.">
              <input
                type="text"
                name="amount_due"
                inputMode="decimal"
                defaultValue={reservation.amount_due ?? ""}
                className={FIELD_CLASS}
              />
            </Field>
          </ActionForm>
        </section>

        <section className="rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">תשלומים</h2>
          {reservation.payments.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              אין תשלומים רשומים.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {reservation.payments.map((payment) => (
                <li key={payment.id} className="flex justify-between gap-2">
                  <span>
                    {PAYMENT_KIND_LABEL[payment.kind]} · {payment.paid_on}
                    {payment.note ? ` · ${payment.note}` : ""}
                  </span>
                  <b>{ils(payment.amount)}</b>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={debtsPath() as Route}
            className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
          >
            רישום תשלום בעמוד החובות
          </Link>
        </section>
      </div>

      <section className="rounded-xl border border-border bg-background p-5">
        <h2 className="font-bold text-ink">שינויים מול הרשות</h2>
        {reservation.changes.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">אין שינויים.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {reservation.changes.map((change) => (
              <li
                key={change.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
              >
                <span>
                  <b>{CHANGE_KIND_LABEL[change.kind]}</b>
                  {change.kind !== CHANGE_KIND.CANCEL
                    ? ` ${change.seats_delta > 0 ? "+" : ""}${change.seats_delta} מקומות`
                    : ""}
                  {change.reference ? ` · ${change.reference}` : ""} ·{" "}
                  {CHANGE_STATUS_LABEL[change.status]}
                </span>
                {change.status === CHANGE_STATUS.REQUESTED && changesAllowed ? (
                  <span className="flex gap-2">
                    <form
                      action={decideChangeAction.bind(
                        null,
                        id,
                        change.id,
                        "approved",
                      )}
                    >
                      <Button type="submit" size="sm">
                        אשר
                      </Button>
                    </form>
                    <form
                      action={decideChangeAction.bind(
                        null,
                        id,
                        change.id,
                        "rejected",
                      )}
                    >
                      <Button type="submit" size="sm" variant="outline">
                        דחה
                      </Button>
                    </form>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {changesAllowed ? (
          <ActionForm
            action={addChangeAction.bind(null, id)}
            submitLabel="רישום שינוי"
            className="mt-4 max-w-lg space-y-4 border-t border-border pt-4"
          >
            <Field label="סוג השינוי">
              <select
                name="kind"
                defaultValue={CHANGE_KIND.REDUCE}
                className={FIELD_CLASS}
              >
                {Object.values(CHANGE_KIND).map((kind) => (
                  <option key={kind} value={kind}>
                    {CHANGE_KIND_LABEL[kind]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="מספר מקומות"
              hint="לביטול מלא אפשר להשאיר ריק. הסימן נקבע לפי סוג השינוי."
            >
              <input
                type="number"
                name="seats_delta"
                inputMode="numeric"
                className={FIELD_CLASS}
              />
            </Field>
            <Field label="אסמכתה">
              <input
                type="text"
                name="reference"
                maxLength={60}
                className={FIELD_CLASS}
              />
            </Field>
          </ActionForm>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            אפשר לרשום שינוי רק בתיאום מאושר.
          </p>
        )}
      </section>
    </div>
  );
}
