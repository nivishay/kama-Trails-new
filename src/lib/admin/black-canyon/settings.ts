import type { SupabaseClient } from "@supabase/supabase-js";
import { BlackCanyonError } from "./errors";
import type { AbsenceReason } from "./queries";

// Writes for the settings screen: the business rules (a single row) and the absence-reason list.
// Direct table writes — RLS lets only admins write, the CHECK constraints bound the values, and
// the audit trigger records each change. Nothing here deletes: a reason is hidden, not removed.

export interface BusinessRulesInput {
  cancellationDaysBefore: number;
  /** "HH:MM", or null when no cutoff time is set. */
  cancellationCutoffTime: string | null;
  deadlineWarningDays: number;
  defaultPricePerSeat: number | null;
  customerPricePerPerson: number | null;
  /** null = never anonymize. */
  bookingRetentionMonths: number | null;
}

const BUSINESS_RULES_ROW_ID = 1;
const REASON_ORDER_STEP = 10;

function throwOnError(
  error: { message: string; code?: string } | null,
  action: string,
): void {
  if (error)
    throw new BlackCanyonError(`${action}: ${error.message}`, error.code);
}

export async function updateBusinessRules(
  client: SupabaseClient,
  input: BusinessRulesInput,
): Promise<void> {
  const { error } = await client
    .from("bc_business_rules")
    .update({
      cancellation_days_before: input.cancellationDaysBefore,
      cancellation_cutoff_time: input.cancellationCutoffTime,
      deadline_warning_days: input.deadlineWarningDays,
      default_price_per_seat: input.defaultPricePerSeat,
      customer_price_per_person: input.customerPricePerPerson,
      booking_retention_months: input.bookingRetentionMonths,
    })
    .eq("id", BUSINESS_RULES_ROW_ID);
  throwOnError(error, "Failed to save business rules");
}

export async function addAbsenceReason(
  client: SupabaseClient,
  name: string,
  sortOrder: number,
): Promise<void> {
  const { error } = await client
    .from("bc_absence_reasons")
    .insert({ name, sort_order: sortOrder });
  throwOnError(error, "Failed to add absence reason");
}

export async function renameAbsenceReason(
  client: SupabaseClient,
  reasonId: string,
  name: string,
): Promise<void> {
  const { error } = await client
    .from("bc_absence_reasons")
    .update({ name })
    .eq("id", reasonId);
  throwOnError(error, "Failed to rename absence reason");
}

export async function setAbsenceReasonActive(
  client: SupabaseClient,
  reasonId: string,
  isActive: boolean,
): Promise<void> {
  const { error } = await client
    .from("bc_absence_reasons")
    .update({ is_active: isActive })
    .eq("id", reasonId);
  throwOnError(error, "Failed to change absence reason visibility");
}

export async function setAbsenceReasonOrder(
  client: SupabaseClient,
  reasonId: string,
  sortOrder: number,
): Promise<void> {
  const { error } = await client
    .from("bc_absence_reasons")
    .update({ sort_order: sortOrder })
    .eq("id", reasonId);
  throwOnError(error, "Failed to reorder absence reason");
}

/** Sort order for a new reason: after every existing one. */
export function nextReasonOrder(reasons: readonly AbsenceReason[]): number {
  const highest = reasons.reduce(
    (max, reason) => Math.max(max, reason.sort_order),
    0,
  );
  return highest + REASON_ORDER_STEP;
}

export interface ReasonOrderUpdate {
  id: string;
  sort_order: number;
}

/**
 * New sort orders after moving `reasonId` one place up or down (list order = sort_order, then
 * name). Returns [] when it cannot move. The whole list is renumbered so ties can never recur.
 */
export function moveReason(
  reasons: readonly AbsenceReason[],
  reasonId: string,
  direction: "up" | "down",
): ReasonOrderUpdate[] {
  const index = reasons.findIndex((reason) => reason.id === reasonId);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || target < 0 || target >= reasons.length) return [];

  const reordered = [...reasons];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  const currentOrder = new Map(
    reasons.map((reason) => [reason.id, reason.sort_order]),
  );
  return reordered
    .map((reason, position) => ({
      id: reason.id,
      sort_order: (position + 1) * REASON_ORDER_STEP,
    }))
    .filter((update) => currentOrder.get(update.id) !== update.sort_order);
}

/** Reasons the attendance form may offer: the active ones, plus the one already chosen (even if hidden). */
export function selectableReasons(
  reasons: readonly AbsenceReason[],
  currentReasonId: string | null,
): AbsenceReason[] {
  return reasons.filter(
    (reason) => reason.is_active || reason.id === currentReasonId,
  );
}
