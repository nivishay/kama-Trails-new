import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPaymentProvider } from "@/lib/payments";
import {
  computeCancellationCharge,
  isSameDayPartialRefundBlocked,
  type CancellationReason,
} from "./cancellation";
import { getBookingsForDeparture } from "./bookings";
import { isCancellable } from "./departure-rules";

/**
 * Guard (don't cancel if we can't refund): a PARTIAL refund on an un-settled same-day charge can't
 * be processed now, so throw BEFORE the booking is cancelled — it stays active and the admin retries
 * tomorrow once the charge settles. Full refunds are never blocked (they void same-day). No-op for
 * un-paid bookings or settled charges.
 */
async function assertRefundableNow(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  bookingId: string,
  reason: CancellationReason,
): Promise<void> {
  // Every failed read must stop the cancellation: skipping this guard would cancel the booking and
  // only then find out the refund can't go through.
  const { data: payRow, error: payError } = await supabase
    .from("payments")
    .select("amount, created_at")
    .eq("booking_id", bookingId)
    .eq("kind", "deposit")
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (payError) throw new Error(`בדיקת התשלום נכשלה: ${payError.message}`);
  const pay = payRow as { amount: number; created_at: string } | null;
  if (!pay) return; // nothing paid → nothing to refund

  const { data: bkRow, error: bkError } = await supabase
    .from("bookings")
    .select("participants_count, departure_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (bkError) throw new Error(`טעינת ההזמנה נכשלה: ${bkError.message}`);
  const bk = bkRow as { participants_count: number; departure_id: string } | null;
  if (!bk) return;

  const { data: depRow, error: depError } = await supabase
    .from("departures")
    .select("date")
    .eq("id", bk.departure_id)
    .maybeSingle();
  if (depError) throw new Error(`טעינת היציאה נכשלה: ${depError.message}`);
  const dep = depRow as { date: string } | null;
  if (!dep?.date) return;

  const charge = computeCancellationCharge({
    departureDate: dep.date,
    participants: bk.participants_count,
    amountPaid: Number(pay.amount),
    reason,
  });
  if (isSameDayPartialRefundBlocked(charge, pay.created_at)) {
    throw new Error(
      "לא ניתן להחזיר תשלום חלקי מעסקה שבוצעה היום — העסקה טרם נסלקה. יש לנסות את הביטול שוב מחר (לאחר הסליקה) או לבצע החזר ידני בקארדקום. ההזמנה לא בוטלה.",
    );
  }
}

// Server-side orchestration for admin cancel + refund (DECISIONS #13/#15/#53/#58).
//
// Race-safety (QA sweep 2026-10-09): the booking is transitioned to cancelled FIRST, atomically,
// via admin_begin_cancellation under a row lock. Only the caller that actually performs the
// transition (did_cancel=true) goes on to refund at Cardcom — so two simultaneous cancels can no
// longer both issue a real refund. The refund is then recorded via admin_record_refund (idempotent).
// Reused by the single-booking flow (2a) and the bulk whole-departure flow (2b, full refund #58).

export interface CancelBookingResult {
  refundAmount: number;
  totalFee: number;
}

interface BeginCancellationRow {
  did_cancel: boolean;
  amount_paid: number;
  charge_provider_ref: string | null;
  departure_date: string | null;
  participants_count: number;
  status_before: string;
}

/** Cancel one booking, refunding paid − #13 fee (or a full refund for a company cancel #58). */
export async function cancelBookingWithRefund(
  bookingId: string,
  reason: CancellationReason,
): Promise<CancelBookingResult> {
  const supabase = await createSupabaseServerClient();

  // Don't cancel if the refund can't go through now (same-day partial charge) — throws, leaving the
  // booking untouched, so the admin retries tomorrow once it settles.
  await assertRefundableNow(supabase, bookingId, reason);

  // Phase 1 — atomically claim the cancellation. Only one concurrent caller gets did_cancel=true.
  const { data, error } = await supabase.rpc("admin_begin_cancellation", {
    p_booking_id: bookingId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  const claim = (data as unknown as BeginCancellationRow[] | null)?.[0];
  if (!claim) throw new Error("ההזמנה לא נמצאה");

  // Lost the race, or already cancelled — must NOT refund (that's what prevents a double refund).
  if (!claim.did_cancel) {
    return { refundAmount: 0, totalFee: 0 };
  }
  if (!claim.departure_date) {
    throw new Error("ליציאה של ההזמנה חסר תאריך");
  }

  const charge = computeCancellationCharge({
    departureDate: claim.departure_date,
    participants: claim.participants_count,
    amountPaid: claim.amount_paid,
    reason,
  });

  // Phase 2 — only the winner refunds + records. The booking is already cancelled at this point, so
  // a Cardcom failure surfaces loudly and the refund is completed manually (see migration note).
  if (charge.refundAmount > 0) {
    if (!claim.charge_provider_ref) {
      // Money is owed but there is no charge transaction to refund against — surface it rather than
      // silently strand the customer's money. The admin resolves it in Cardcom by hand.
      throw new Error("לא נמצאה עסקת חיוב להחזר — יש לטפל בהחזר ידנית");
    }
    const provider = getPaymentProvider();
    // A full refund (no fee kept) may fall back to a void if the credit is declined on a same-day
    // charge; a partial refund cannot (a void would return the kept fee), so it stays credit-only.
    const result = await provider.refund({
      providerRef: claim.charge_provider_ref,
      amount: charge.refundAmount,
      voidFallback: charge.totalFee === 0,
    });
    if (!result.success) {
      throw new Error("ההחזר נדחה על ידי חברת הסליקה");
    }
    const { error: recordError } = await supabase.rpc("admin_record_refund", {
      p_booking_id: bookingId,
      p_refund_amount: charge.refundAmount,
      p_refund_provider_ref: result.providerRef,
      p_provider: "cardcom",
    });
    if (recordError) throw new Error(recordError.message);
  }

  return { refundAmount: charge.refundAmount, totalFee: charge.totalFee };
}

export interface CancelDepartureResult {
  cancelledBookings: number;
  totalRefunded: number;
}

/**
 * Cancel a whole departure: stop sales, give every booking a full refund (#58), then mark the
 * departure cancelled. Sequential so one refund failure surfaces before the departure flips — the
 * remaining bookings stay active and the admin can retry (already-cancelled bookings are skipped).
 */
export async function cancelDepartureWithRefunds(
  departureId: string,
): Promise<CancelDepartureResult> {
  const supabase = await createSupabaseServerClient();

  // Close it first, or someone could register while the refunds run and stay booked on a
  // cancelled trip.
  const { error: closeError } = await supabase
    .from("departures")
    .update({ status: "closed" })
    .eq("id", departureId)
    .eq("status", "open");
  if (closeError) {
    throw new Error(`סגירת ההרשמה נכשלה: ${closeError.message}`);
  }

  const bookings = await getBookingsForDeparture(departureId);
  const active = bookings.filter(isCancellable);

  let totalRefunded = 0;
  for (const booking of active) {
    const result = await cancelBookingWithRefund(booking.id, "departure_cancelled");
    totalRefunded += result.refundAmount;
  }

  const { error } = await supabase
    .from("departures")
    .update({ status: "cancelled" })
    .eq("id", departureId);
  if (error) {
    throw new Error(`עדכון סטטוס היציאה נכשל: ${error.message}`);
  }

  return { cancelledBookings: active.length, totalRefunded };
}
