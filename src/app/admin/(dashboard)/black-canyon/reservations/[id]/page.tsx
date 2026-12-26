import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BackLink,
  PageTitle,
} from "@/components/admin/black-canyon/page-header";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import {
  AmountField,
  InputField,
  NumberField,
  SelectField,
} from "@/components/admin/black-canyon/form-field";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { StatCard } from "@/components/admin/black-canyon/stat-card";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { SubmitButton } from "@/components/admin/black-canyon/submit-button";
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
  RESERVATION_STATUS_PILL,
  isCancelledReservation,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  addChangeAction,
  decideChangeAction,
  updateReservationAction,
} from "../../actions-authority";
import { dayPath, debtsPath } from "../../paths";
import { readFlash } from "../../flash-redirect";

export default async function ReservationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuidLike(id)) notFound();

  const client = await createSupabaseServerClient();
  const reservation = await fetchReservation(client, id);
  if (!reservation) notFound();

  const approved = approvedSeats(reservation);
  const paid = paidToAuthority(reservation.payments);
  const changesAllowed = reservation.status === RESERVATION_STATUS.CONFIRMED;
  const seatsLocked =
    reservation.status === RESERVATION_STATUS.CONFIRMED ||
    isCancelledReservation(reservation.status);

  return (
    <div className="space-y-6">
      <BackLink href={dayPath(reservation.tour_date)} label="חזרה ליום" />
      <FlashBanner flash={await readFlash()} />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title={
            <>
              {RESERVATION_KIND_LABEL[reservation.kind]} ·{" "}
              {referenceLabel(reservation.reference)}
            </>
          }
          subtitle={hebrewLongDate(reservation.tour_date)}
        />
        <StatusPill label={RESERVATION_STATUS_PILL[reservation.status]} />
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="התבקשו" value={reservation.seats_requested} />
        <StatCard label="מקומות מאושרים כעת" value={approved} />
        <StatCard
          label="לתשלום"
          value={
            reservation.amount_due === null
              ? "לא הוזן"
              : ils(reservation.amount_due)
          }
        />
        <StatCard label="שולם" value={ils(paid)} />
      </div>
      <p className="text-xs text-muted-foreground">
        רק שינוי שאושר משנה את מספר המקומות המאושרים. שינוי שהתבקש או נדחה לא
        משפיע.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-background p-5">
          <h2 className="font-bold text-ink">פרטי התיאום</h2>
          <ActionForm
            action={updateReservationAction.bind(null, id)}
            submitLabel="שמירה"
            className="mt-3 space-y-4"
          >
            <InputField
              label="אסמכתה"
              type="text"
              name="reference"
              maxLength={60}
              defaultValue={reservation.reference}
            />
            <NumberField
              label="מקומות שהתבקשו"
              hint={
                seatsLocked
                  ? "לשינוי הכמות אחרי אישור השתמשו ב״שינוי תיאום״."
                  : undefined
              }
              name="seats_requested"
              min={1}
              required
              readOnly={seatsLocked}
              defaultValue={reservation.seats_requested}
              className={seatsLocked ? "bg-muted" : undefined}
            />
            <AmountField
              label="סכום לתשלום לרשות (₪)"
              hint="ריק = לא הוזן."
              name="amount_due"
              defaultValue={reservation.amount_due ?? ""}
            />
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
            href={debtsPath(id)}
            className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
          >
            רישום תשלום לתיאום הזה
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
                      <SubmitButton size="sm">אשר</SubmitButton>
                    </form>
                    <form
                      action={decideChangeAction.bind(
                        null,
                        id,
                        change.id,
                        "rejected",
                      )}
                    >
                      <SubmitButton size="sm" variant="outline">
                        דחה
                      </SubmitButton>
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
            <SelectField
              label="סוג השינוי"
              name="kind"
              defaultValue={CHANGE_KIND.REDUCE}
              options={Object.entries(CHANGE_KIND_LABEL)}
            />
            <NumberField
              label="מספר מקומות"
              hint="לביטול מלא אפשר להשאיר ריק. הסימן נקבע לפי סוג השינוי."
              name="seats_delta"
            />
            <InputField
              label="אסמכתה"
              type="text"
              name="reference"
              maxLength={60}
            />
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
