import {
  attentionItem,
  summarizeDay,
  type AttentionItem,
  type DaySummary,
} from "./attention";
import { addDays } from "./iso-dates";
import type { DeadlineRules, TourDayData } from "./types";

// The home screen's "one picture": what to show from the next 30 days (plus a short look back so a
// day that still needs attendance does not vanish the moment it passes).

export const UPCOMING_WINDOW_DAYS = 30;
export const ATTENDANCE_LOOKBACK_DAYS = 14;
const NEXT_TOURS_SHOWN = 4;

export interface Overview {
  summaries: DaySummary[];
  /** Days that are not past, oldest first. */
  upcoming: DaySummary[];
  nextTours: DaySummary[];
  approvedTotal: number;
  committedTotal: number;
  attentionItems: AttentionItem[];
}

export function overviewRange(today: string): { from: string; to: string } {
  return {
    from: addDays(today, -ATTENDANCE_LOOKBACK_DAYS),
    to: addDays(today, UPCOMING_WINDOW_DAYS),
  };
}

export function buildOverview(
  days: readonly TourDayData[],
  today: string,
  rules: DeadlineRules,
): Overview {
  const summaries = days
    .map((day) => summarizeDay(day, today, rules))
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = summaries.filter((summary) => !summary.isPast);

  return {
    summaries,
    upcoming,
    nextTours: upcoming.slice(0, NEXT_TOURS_SHOWN),
    approvedTotal: upcoming.reduce(
      (total, summary) => total + summary.approved,
      0,
    ),
    committedTotal: upcoming.reduce(
      (total, summary) => total + summary.committed,
      0,
    ),
    attentionItems: summaries
      .filter((summary) => summary.needsAttention)
      .map((summary) => attentionItem(summary, today)),
  };
}
