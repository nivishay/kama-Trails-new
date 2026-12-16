import { dayBookings, isCommitted, seatCounts } from "./capacity";
import { cancellationDeadline, deadlineIsNear } from "./deadlines";
import { hebrewShortDate } from "./hebrew-dates";
import {
  NO_STATUS_LABEL,
  RESERVATION_STATUS,
  type DeadlineRules,
  type StatusLabel,
  type TourDayData,
} from "./types";

// Day summaries and "needs checking" flags. Every flag has a text label, never colour alone.

export const FLAG = {
  SHORTFALL: "shortfall",
  CANCELLED_BY_AUTHORITY: "cancelled_by_authority",
  DEADLINE_NEAR: "deadline_near",
  AWAITING_CONFIRMATION: "awaiting_confirmation",
  ATTENDANCE_MISSING: "attendance_missing",
} as const;
export type Flag = (typeof FLAG)[keyof typeof FLAG];

// Flags that put a date on the "needs checking" list. AWAITING_CONFIRMATION is shown on the
// calendar but is not, by itself, something the admin must act on today.
const ACTION_FLAGS: readonly Flag[] = [
  FLAG.SHORTFALL,
  FLAG.CANCELLED_BY_AUTHORITY,
  FLAG.DEADLINE_NEAR,
  FLAG.ATTENDANCE_MISSING,
];

const PERCENT = 100;

export interface DaySummary {
  date: string;
  approved: number;
  committed: number;
  committedUnpaid: number;
  /** approved − committed. Negative = shortfall at the INPA. */
  balance: number;
  reservationsCount: number;
  cancellationDeadline: string;
  isPast: boolean;
  flags: readonly Flag[];
  needsAttention: boolean;
  /** 0–100, how much of the approved seats customers hold. 0 when nothing is approved. */
  fillPercent: number;
}

function computeFlags(
  day: TourDayData,
  context: {
    balance: number;
    isPast: boolean;
    deadline: string;
    today: string;
  },
  rules: DeadlineRules,
): Flag[] {
  const flags: Flag[] = [];
  if (context.isPast) {
    const attendanceMissing = dayBookings(day).some(
      (booking) => isCommitted(booking) && booking.attended_count === null,
    );
    if (attendanceMissing) flags.push(FLAG.ATTENDANCE_MISSING);
    return flags;
  }

  const hasReservationWithStatus = (status: string) =>
    day.reservations.some((reservation) => reservation.status === status);
  if (context.balance < 0) flags.push(FLAG.SHORTFALL);
  if (hasReservationWithStatus(RESERVATION_STATUS.CANCELLED_BY_AUTHORITY)) {
    flags.push(FLAG.CANCELLED_BY_AUTHORITY);
  }
  if (
    context.balance > 0 &&
    deadlineIsNear(context.deadline, context.today, rules)
  ) {
    flags.push(FLAG.DEADLINE_NEAR);
  }
  if (hasReservationWithStatus(RESERVATION_STATUS.SUBMITTED)) {
    flags.push(FLAG.AWAITING_CONFIRMATION);
  }
  return flags;
}

/** All numbers and flags for one date. `today` is the Israel calendar date ("YYYY-MM-DD"). */
export function summarizeDay(
  day: TourDayData,
  today: string,
  rules: DeadlineRules,
): DaySummary {
  const counts = seatCounts(day);
  const deadline = cancellationDeadline(day.date, rules);
  const isPast = day.date < today;
  const flags = computeFlags(
    day,
    { balance: counts.balance, isPast, deadline, today },
    rules,
  );

  return {
    date: day.date,
    approved: counts.approved,
    committed: counts.committed,
    committedUnpaid: counts.committedUnpaid,
    balance: counts.balance,
    reservationsCount: day.reservations.length,
    cancellationDeadline: deadline,
    isPast,
    flags,
    needsAttention: flags.some((flag) => ACTION_FLAGS.includes(flag)),
    // Math.round rounds halves up; Django's round() rounds halves to even. The difference is at
    // most 1% on a progress bar, so the plain behaviour is kept.
    fillPercent:
      counts.approved > 0
        ? Math.min(
            PERCENT,
            Math.round((PERCENT * counts.committed) / counts.approved),
          )
        : 0,
  };
}

/** The deadline as the admin reads it: "היום" when it is today, else a short Hebrew date. */
function deadlineWhen(summary: DaySummary, today: string): string {
  return summary.cancellationDeadline === today
    ? "היום"
    : hebrewShortDate(summary.cancellationDeadline);
}

/** The single most important status of a day, as shown on the calendar. First match wins. */
export function statusLabel(summary: DaySummary, today: string): StatusLabel {
  const has = (flag: Flag) => summary.flags.includes(flag);
  if (summary.isPast) {
    return has(FLAG.ATTENDANCE_MISSING)
      ? { text: "חסרה נוכחות", tone: "grey" }
      : { text: "הסתיים", tone: "grey" };
  }
  if (has(FLAG.CANCELLED_BY_AUTHORITY))
    return { text: "בוטל ברשות", tone: "red" };
  if (has(FLAG.SHORTFALL))
    return { text: `חסרים ${-summary.balance}`, tone: "red" };
  if (has(FLAG.DEADLINE_NEAR)) {
    return summary.cancellationDeadline === today
      ? { text: "ביטול עד היום", tone: "amber" }
      : {
          text: `ביטול עד ${hebrewShortDate(summary.cancellationDeadline)}`,
          tone: "amber",
        };
  }
  if (has(FLAG.AWAITING_CONFIRMATION))
    return { text: "ממתין לאישור", tone: "grey" };
  if (summary.approved > 0 && summary.balance === 0)
    return { text: "מלא", tone: "ok" };
  return NO_STATUS_LABEL;
}

export interface AttentionItem {
  summary: DaySummary;
  title: string;
  badge: StatusLabel;
}

/** Title and badge for a row in the "needs checking today" list. */
export function attentionItem(
  summary: DaySummary,
  today: string,
): AttentionItem {
  const has = (flag: Flag) => summary.flags.includes(flag);
  if (has(FLAG.CANCELLED_BY_AUTHORITY)) {
    return {
      summary,
      title: "הרשות ביטלה את התיאום",
      badge: { text: "בוטל ברשות", tone: "red" },
    };
  }
  if (has(FLAG.SHORTFALL)) {
    return {
      summary,
      title: `חסרים ${-summary.balance} מקומות ברשות`,
      badge: { text: "פער במקומות", tone: "red" },
    };
  }
  if (has(FLAG.DEADLINE_NEAR)) {
    return {
      summary,
      title: `${summary.balance} מקומות פנויים אצלך`,
      badge: {
        text: `מועד הביטול: ${deadlineWhen(summary, today)}`,
        tone: "amber",
      },
    };
  }
  return {
    summary,
    title: "לא נרשמה נוכחות",
    badge: { text: "חסרה נוכחות", tone: "grey" },
  };
}
