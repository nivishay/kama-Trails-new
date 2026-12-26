import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/admin/black-canyon/page-header";
import { StatCard } from "@/components/admin/black-canyon/stat-card";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { FillBar } from "@/components/admin/black-canyon/fill-bar";
import { authorityDebts, customerDebt } from "@/lib/admin/black-canyon/debts";
import {
  fetchActiveBookings,
  fetchBusinessRules,
  fetchDebtReservations,
  fetchTourDays,
} from "@/lib/admin/black-canyon/queries";
import {
  buildOverview,
  overviewRange,
} from "@/lib/admin/black-canyon/overview";
import {
  greetingNow,
  hebrewShortDate,
  hebrewWeekday,
} from "@/lib/admin/black-canyon/hebrew-dates";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { ils } from "@/lib/admin/black-canyon/money";
import { countPendingInpaEmails } from "@/lib/admin/black-canyon/inpa-emails";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  NEW_TOUR_DAY_PATH,
  bookingsPath,
  calendarPath,
  dayPath,
  debtsPath,
  inpaEmailsPath,
  newBookingPath,
} from "./paths";
import type {
  AttentionItem,
  DaySummary,
} from "@/lib/admin/black-canyon/attention";

// "מבט כללי" — the one-picture home. Read-only: it never changes data.

function AttentionPanel({ items }: { items: AttentionItem[] }) {
  return (
    <section
      id="attention"
      className="scroll-mt-4 rounded-xl border border-border bg-background p-5"
    >
      <h2 className="font-bold text-ink">כדאי לבדוק היום</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          אין כרגע תאריכים שדורשים בדיקה.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => (
            <li key={item.summary.date}>
              <Link
                href={dayPath(item.summary.date)}
                className="flex items-center gap-3 py-3 transition-colors hover:bg-muted/50"
              >
                <span className="w-16 shrink-0 text-sm font-semibold text-ink">
                  {hebrewShortDate(item.summary.date)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {item.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {item.summary.approved} אושרו ברשות ·{" "}
                    {item.summary.committed} שמורים ללקוחות
                  </span>
                </span>
                <StatusPill label={item.badge} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        תצוגת מידע בלבד. הפעולות מול הרשות והלקוחות נשארות ידניות.
      </p>
    </section>
  );
}

function NextToursPanel({ tours }: { tours: DaySummary[] }) {
  return (
    <section className="rounded-xl border border-border bg-background p-5">
      <h2 className="font-bold text-ink">הטיולים הקרובים</h2>
      {tours.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          אין טיולים ב־30 הימים הקרובים.{" "}
          <Link
            href={NEW_TOUR_DAY_PATH}
            className="font-medium text-primary hover:underline"
          >
            הוספת תאריך
          </Link>
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {tours.map((tour) => (
            <li key={tour.date}>
              <Link href={dayPath(tour.date)} className="block">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-ink">
                    {hebrewShortDate(tour.date)} · יום{" "}
                    {hebrewWeekday(tour.date)}
                  </span>
                  <span className="text-muted-foreground">
                    <b className="text-ink">{tour.committed}</b>/{tour.approved}
                  </span>
                </div>
                <FillBar percent={tour.fillPercent} className="mt-2" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function BlackCanyonHomePage() {
  const client = await createSupabaseServerClient();
  const today = israelTodayIso();
  const [rules, days, activeBookings, debtReservations, pendingEmails] =
    await Promise.all([
      fetchBusinessRules(client),
      fetchTourDays(client, overviewRange(today)),
      fetchActiveBookings(client),
      fetchDebtReservations(client),
      countPendingInpaEmails(client),
    ]);
  const overview = buildOverview(days, today, rules);
  const customer = customerDebt(activeBookings);
  const authority = authorityDebts(debtReservations);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-6">
        <PageTitle
          title={<>{greetingNow()}.</>}
          subtitle="כל הטיולים וההזמנות שלך, בתמונה אחת."
        />
        <Button asChild>
          <Link href={newBookingPath()}>הזמנה חדשה +</Link>
        </Button>
      </header>

      {pendingEmails > 0 ? (
        <Link
          href={inpaEmailsPath()}
          className="block rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 hover:underline"
        >
          {pendingEmails === 1
            ? "מייל אחד מהרשות ממתין לאישור שלך"
            : `${pendingEmails} מיילים מהרשות ממתינים לאישור שלך`}
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard
          label="טיולים קרובים החודש"
          value={overview.upcoming.length}
          href={calendarPath()}
        />
        <StatCard label="אושרו ברשות" value={overview.approvedTotal} />
        <StatCard label="שמורים ללקוחות" value={overview.committedTotal} />
        <StatCard
          label="דורש בדיקה"
          value={overview.attentionItems.length}
          tone={overview.attentionItems.length > 0 ? "red" : "default"}
          href="#attention"
        />
        <StatCard
          label="חוב לקוחות"
          value={ils(customer.totalOpen)}
          href={bookingsPath()}
          hint={
            <>
              {customer.openCount} הזמנות לא שולמו במלואן
              {customer.priceMissingCount > 0
                ? ` · ${customer.priceMissingCount} ללא מחיר`
                : ""}
            </>
          }
        />
        <StatCard
          label="חוב פתוח לרשות"
          value={ils(authority.totalOpen)}
          href={debtsPath()}
          tone={authority.totalOpen > 0 ? "amber" : "default"}
          hint={
            authority.amountMissingCount > 0
              ? `${authority.amountMissingCount} תיאומים ללא סכום`
              : undefined
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AttentionPanel items={overview.attentionItems} />
        <NextToursPanel tours={overview.nextTours} />
      </div>
    </div>
  );
}
