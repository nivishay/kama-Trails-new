import type { Route } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/black-canyon/action-form";
import { FIELD_CLASS, Field } from "@/components/admin/black-canyon/form-field";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { StatCard } from "@/components/admin/black-canyon/stat-card";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import {
  authorityDebts,
  type ReservationDebt,
} from "@/lib/admin/black-canyon/debts";
import { referenceLabel } from "@/lib/admin/black-canyon/day-view";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { ils } from "@/lib/admin/black-canyon/money";
import { fetchDebtReservations } from "@/lib/admin/black-canyon/queries";
import {
  PAYMENT_KIND,
  PAYMENT_KIND_LABEL,
  RESERVATION_KIND_LABEL,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recordPaymentAction } from "../actions-authority";
import { dayPath, reservationPath } from "../paths";
import { readFlash } from "../flash-redirect";

function slashDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}

function reservationOptionLabel(debt: ReservationDebt): string {
  const { reservation } = debt;
  return `${referenceLabel(reservation.reference)} · ${slashDate(reservation.tour_date)}`;
}

function DebtsTable({ rows }: { rows: ReservationDebt[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-background">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {["תאריך", "תיאום", "סוג", "לתשלום", "שולם", "יתרה", "מצב"].map(
              (heading) => (
                <th key={heading} className="px-3 py-3 text-start font-medium">
                  {heading}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-3 py-6 text-muted-foreground">
                אין תיאומים מאושרים.
              </td>
            </tr>
          ) : (
            rows.map((debt) => (
              <tr key={debt.reservation.id} className="border-t border-border">
                <td className="px-3 py-3">
                  <Link
                    href={dayPath(debt.reservation.tour_date) as Route}
                    className="font-medium text-primary hover:underline"
                  >
                    {slashDate(debt.reservation.tour_date)}
                  </Link>
                </td>
                <td className="px-3 py-3">
                  <Link
                    href={reservationPath(debt.reservation.id) as Route}
                    className="hover:underline"
                  >
                    {referenceLabel(debt.reservation.reference)}
                  </Link>
                </td>
                <td className="px-3 py-3">
                  {RESERVATION_KIND_LABEL[debt.reservation.kind]}
                </td>
                <td className="px-3 py-3">
                  {debt.amountDue === null ? "—" : ils(debt.amountDue)}
                </td>
                <td className="px-3 py-3">{ils(debt.paid)}</td>
                <td className="px-3 py-3">
                  {debt.open === null ? "—" : ils(debt.open)}
                </td>
                <td className="px-3 py-3">
                  <StatusPill label={debt.state} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default async function DebtsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { reservation } = await searchParams;
  const client = await createSupabaseServerClient();
  const debts = authorityDebts(await fetchDebtReservations(client));
  const payable = [...debts.rows, ...debts.checkRefund];
  // Coming from a reservation's page: preselect it, but only if it is one we can pay against.
  const preselected = payable.find(
    (debt) => debt.reservation.id === reservation,
  )?.reservation.id;

  return (
    <div className="space-y-6">
      <FlashBanner flash={await readFlash()} />
      <h1 className="text-2xl font-bold text-ink">חובות מול הרשות</h1>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="סכום לתשלום" value={ils(debts.totalDue)} />
        <StatCard label="שולם" value={ils(debts.totalPaid)} />
        <StatCard
          label="יתרה פתוחה"
          value={ils(debts.totalOpen)}
          tone={debts.totalOpen > 0 ? "amber" : undefined}
          hint={
            debts.amountMissingCount > 0
              ? `${debts.amountMissingCount} תיאומים ללא סכום`
              : undefined
          }
        />
      </div>

      <section
        id="payment"
        className="scroll-mt-4 rounded-xl border border-border bg-background p-5"
      >
        <h2 className="font-bold text-ink">רישום תשלום או זיכוי</h2>
        {payable.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            אין תיאום לרישום תשלום.
          </p>
        ) : (
          <ActionForm
            action={recordPaymentAction}
            submitLabel="רישום"
            className="mt-3 max-w-lg space-y-4"
          >
            <Field label="תיאום">
              <select
                name="reservation_id"
                required
                defaultValue={preselected}
                className={FIELD_CLASS}
              >
                {payable.map((debt) => (
                  <option key={debt.reservation.id} value={debt.reservation.id}>
                    {reservationOptionLabel(debt)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="סוג">
              <select
                name="kind"
                defaultValue={PAYMENT_KIND.PAYMENT}
                className={FIELD_CLASS}
              >
                {Object.values(PAYMENT_KIND).map((kind) => (
                  <option key={kind} value={kind}>
                    {PAYMENT_KIND_LABEL[kind]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="סכום (₪)">
              <input
                type="text"
                name="amount"
                inputMode="decimal"
                required
                className={FIELD_CLASS}
              />
            </Field>
            <Field label="תאריך">
              <input
                type="date"
                name="paid_on"
                required
                defaultValue={israelTodayIso()}
                className={FIELD_CLASS}
              />
            </Field>
            <Field label="הערה / אסמכתה">
              <input
                type="text"
                name="note"
                maxLength={200}
                className={FIELD_CLASS}
              />
            </Field>
          </ActionForm>
        )}
      </section>

      <DebtsTable rows={debts.rows} />
      <p className="text-xs text-muted-foreground">
        הסכום לתשלום הוא שדה ידני עד שמבנה החיוב של הרשות יאומת. תיאום ללא סכום
        מופיע כ״סכום לא הוזן״.
      </p>

      {debts.checkRefund.length > 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-bold text-amber-900">
            לבדוק זיכוי: תיאומים שבוטלו על ידי הרשות ושולם עליהם
          </h2>
          <ul className="mt-3 space-y-1 text-sm text-amber-900">
            {debts.checkRefund.map((debt) => (
              <li key={debt.reservation.id}>
                {reservationOptionLabel(debt)} · שולם {ils(debt.paid)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
