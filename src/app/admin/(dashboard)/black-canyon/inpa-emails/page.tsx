import Link from "next/link";
import { FlashBanner } from "@/components/admin/black-canyon/flash-banner";
import { PageTitle } from "@/components/admin/black-canyon/page-header";
import { StatusPill } from "@/components/admin/black-canyon/status-pill";
import { SubmitButton } from "@/components/admin/black-canyon/submit-button";
import {
  hebrewLongDate,
  hebrewWeekday,
} from "@/lib/admin/black-canyon/hebrew-dates";
import {
  canApply,
  emailProposal,
  emailTitle,
  emailWarnings,
  fetchPendingInpaEmails,
  fetchReservationsByReference,
  gmailLink,
  type MatchedReservation,
  type PendingInpaEmail,
} from "@/lib/admin/black-canyon/inpa-emails";
import { formatIsraelDayMonthTime } from "@/lib/admin/black-canyon/iso-dates";
import { fetchBusinessRules } from "@/lib/admin/black-canyon/queries";
import {
  RESERVATION_STATUS_PILL,
  type DeadlineRules,
} from "@/lib/admin/black-canyon/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  applyInpaEmailAction,
  dismissInpaEmailAction,
} from "../actions-inpa-emails";
import { readFlash } from "../flash-redirect";
import { reservationPath } from "../paths";

// Emails from the INPA, each with the change it proposes. Nothing changes until the admin approves.

function EmailFacts({ email }: { email: PendingInpaEmail }) {
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      {email.reference ? <bdi>{email.reference}</bdi> : "ללא מספר הזמנה"}
      {email.tour_date
        ? ` · יום ${hebrewWeekday(email.tour_date)}, ${hebrewLongDate(email.tour_date)}`
        : ""}
      {email.seats ? ` · ${email.seats} גולשים` : ""}
    </p>
  );
}

function EmailActions({
  email,
  applicable,
}: {
  email: PendingInpaEmail;
  applicable: boolean;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {applicable ? (
        <form action={applyInpaEmailAction.bind(null, email.id)}>
          <SubmitButton size="sm">אישור ועדכון</SubmitButton>
        </form>
      ) : null}
      <form action={dismissInpaEmailAction.bind(null, email.id)}>
        <SubmitButton size="sm" variant="outline">
          {applicable ? "סימון כטופל בלי עדכון" : "סימון כטופל"}
        </SubmitButton>
      </form>
      <a
        href={gmailLink(email.gmail_message_id)}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm font-medium text-primary hover:underline"
      >
        פתיחת המייל ב־Gmail
      </a>
    </div>
  );
}

function EmailCard({
  email,
  match,
  rules,
}: {
  email: PendingInpaEmail;
  match: MatchedReservation | undefined;
  rules: DeadlineRules;
}) {
  return (
    <li className="rounded-xl border border-border bg-background p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold text-ink">{emailTitle(email)}</h2>
        <span className="text-xs text-muted-foreground">
          התקבל {formatIsraelDayMonthTime(email.received_at)}
        </span>
      </div>
      <EmailFacts email={email} />
      <p className="mt-3 text-sm text-ink">{emailProposal(email, match)}</p>
      {match ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Link
            href={reservationPath(match.id)}
            className="font-medium text-primary hover:underline"
          >
            לתיאום במערכת
          </Link>
          <StatusPill label={RESERVATION_STATUS_PILL[match.status]} />
        </p>
      ) : null}
      {emailWarnings(email, rules).map((warning) => (
        <p
          key={warning}
          className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {warning}
        </p>
      ))}
      <EmailActions email={email} applicable={canApply(email, match)} />
    </li>
  );
}

export default async function InpaEmailsPage() {
  const client = await createSupabaseServerClient();
  const [emails, rules, flash] = await Promise.all([
    fetchPendingInpaEmails(client),
    fetchBusinessRules(client),
    readFlash(),
  ]);
  const reservations = await fetchReservationsByReference(
    client,
    emails.flatMap((email) => email.reference ?? []),
  );

  return (
    <div className="space-y-6">
      <PageTitle
        title="מיילים מהרשות"
        subtitle="כל מייל מציע עדכון. שום דבר לא משתנה עד שמאשרים."
      />
      <FlashBanner flash={flash} />
      {emails.length === 0 ? (
        <p className="rounded-xl border border-border bg-background p-5 text-sm text-muted-foreground">
          אין מיילים שממתינים לטיפול.
        </p>
      ) : (
        <ul className="space-y-4">
          {emails.map((email) => (
            <EmailCard
              key={email.id}
              email={email}
              match={reservations.get(email.reference ?? "")}
              rules={rules}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
