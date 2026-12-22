import { addDays } from "./iso-dates";
import type { DeadlineRules } from "./types";

// Cancellation deadline at the INPA. The number of days comes from the business rules because the
// plan marks it unverified. Holidays are NOT handled until the INPA's policy is confirmed.

/** Last calendar day to cancel unneeded seats at the INPA without losing money. */
export function cancellationDeadline(
  tourDay: string,
  rules: DeadlineRules,
): string {
  return addDays(tourDay, -rules.cancellation_days_before);
}

/** True from `deadline_warning_days` before the deadline until the deadline itself. */
export function deadlineIsNear(
  deadline: string,
  today: string,
  rules: DeadlineRules,
): boolean {
  return (
    today <= deadline && deadline <= addDays(today, rules.deadline_warning_days)
  );
}
