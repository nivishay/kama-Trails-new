// Cancellation fee + refund math (DECISIONS #15/#58). PERCENTAGE model adopted 2026-11-14 from
// the client's "מדיניות השתתפות, תשלום וביטול" document, superseding the earlier fixed-₪ #13 tiers.
// Pure and framework-free so it is trivially unit-testable and reused by both the single-booking
// cancel (2a) and the whole-departure cancel (2b). Money movement (Cardcom refund, ledger row)
// lives elsewhere — this only decides *how much*.

import { israelCalendarDate } from "@/lib/format/timezone";

/** Who initiated the cancel — determines whether the fee tiers apply at all (#58). */
export type CancellationReason = "customer_request" | "departure_cancelled";

const MS_PER_DAY = 86_400_000;

// Customer-cancellation fee as a PERCENTAGE of the amount paid, by whole calendar days before
// departure. The policy's "72 שעות" boundary maps to 3 calendar days (matching
// daysUntilDeparture's granularity). A company/departure cancel (#58) never charges a fee —
// a full refund regardless of these tiers. These percentages are the single source of truth:
// the customer-facing /cancellation-policy page quotes them and a test keeps the two in sync.
export const REGISTRATION_FEE_PERCENT = 10; // ≥5 days before: full refund minus 10% registration fee
export const PARTIAL_REFUND_FEE_PERCENT = 50; // 72h–5 days before: 50% refund (50% fee)
export const NO_REFUND_FEE_PERCENT = 100; // under 72h before: no refund (full forfeit)

/** Round a money amount to whole agorot so fee + refund always sum back to the amount paid. */
function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The computed outcome of cancelling a booking: what the company keeps and what the customer gets back. */
export interface CancellationCharge {
  /** Whole calendar days from today to the departure date (negative if already past). */
  daysUntilDeparture: number;
  /** Amount kept by the company as the cancellation fee (never exceeds what was paid). */
  totalFee: number;
  /** Amount refunded to the customer = amountPaid − totalFee. */
  refundAmount: number;
  /** True when the customer forfeits the entire amount (within-48h tier). */
  fullForfeit: boolean;
}

export interface CancellationChargeInput {
  /** Departure calendar date, "YYYY-MM-DD". */
  departureDate: string;
  /** Seats on the booking. Kept for validation/context; the fee is now a % of the total paid. */
  participants: number;
  /** Total already paid for the booking (from the payments ledger). */
  amountPaid: number;
  reason: CancellationReason;
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

/** Parse "YYYY-MM-DD" to a UTC-midnight timestamp; throws on malformed input. */
function toUtcMidnight(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) {
    throw new Error(`Invalid ISO date: "${iso}"`);
  }
  const [, year, month, day] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
}

/**
 * Whole calendar days from `now`'s local date to the departure date. Uses the local calendar day
 * as "today" (matching isPastDate), so a departure later today is 0 days out, tomorrow is 1, etc.
 */
export function daysUntilDeparture(departureDate: string, now: Date = new Date()): number {
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((toUtcMidnight(departureDate) - todayUtc) / MS_PER_DAY);
}

/**
 * Whether a refund can't be processed right now because it's a PARTIAL refund on an un-settled
 * same-day charge. Card networks decline a credit until the charge settles (overnight), and a
 * void can't return a partial amount (it would also hand back the kept fee) — so the admin must
 * retry the cancellation tomorrow once it settles. A FULL refund is never blocked here: it falls
 * back to a same-day void. Un-paid bookings (refundAmount 0) aren't blocked either.
 */
export function isSameDayPartialRefundBlocked(
  charge: Pick<CancellationCharge, "refundAmount" | "totalFee">,
  chargeCreatedAtIso: string,
  now: Date = new Date(),
): boolean {
  if (!(charge.refundAmount > 0) || charge.totalFee <= 0) {
    return false; // full refund (void-able same-day) or nothing to refund
  }
  return (
    israelCalendarDate(chargeCreatedAtIso) ===
    israelCalendarDate(now.toISOString())
  );
}

/** The customer-cancellation fee, as a percent of the amount paid, this many days before departure. */
export function customerFeePercent(days: number): number {
  if (days >= 5) return REGISTRATION_FEE_PERCENT; // 10% registration fee
  if (days >= 3) return PARTIAL_REFUND_FEE_PERCENT; // 50% (the 72h–5 day band)
  return NO_REFUND_FEE_PERCENT; // under 72h: no refund
}

/**
 * Decide the fee kept and the amount refunded for a cancellation.
 * - `departure_cancelled` (company cancel): always a full refund, no fee (#58).
 * - `customer_request`: apply the percentage tier by days-before-departure; the fee is a
 *   percentage of what was paid, so it never exceeds it, and the under-72h tier forfeits it all.
 */
export function computeCancellationCharge(
  input: CancellationChargeInput,
): CancellationCharge {
  const { departureDate, participants, amountPaid, reason, now } = input;
  if (participants < 1) {
    throw new Error("participants must be at least 1");
  }
  if (amountPaid < 0) {
    throw new Error("amountPaid must not be negative");
  }

  const days = daysUntilDeparture(departureDate, now);

  // Company/departure cancel → full refund to all, whatever the calendar says (#58).
  if (reason === "departure_cancelled") {
    return {
      daysUntilDeparture: days,
      totalFee: 0,
      refundAmount: amountPaid,
      fullForfeit: false,
    };
  }

  const feePercent = customerFeePercent(days);
  // Fee is a percentage of what was paid; min() guards against any rounding drift above it.
  const totalFee = Math.min(amountPaid, roundMoney((amountPaid * feePercent) / 100));
  return {
    daysUntilDeparture: days,
    totalFee,
    refundAmount: roundMoney(amountPaid - totalFee),
    fullForfeit: totalFee >= amountPaid && amountPaid > 0,
  };
}
