import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { DepartureStatus } from "@/lib/catalog/types";
import { isUuidLike } from "@/lib/ids";
import { fetchAllPages } from "@/lib/supabase/fetch-all-pages";
import { payLinkForBooking } from "./pay-link";

export type BookingStatus = "held" | "confirmed" | "cancelled" | "expired";

/** Payment/receipt state for a booking, derived from the payments ledger (ADR 0001). */
export interface BookingPayment {
  paid: boolean;
  receiptNumber: number | null;
  receiptUrl: string | null;
  /** Paid, but the seat was never confirmed (the money came after the hold expired) — #43. */
  anomaly: boolean;
  /** The customer was charged more than once, e.g. by paying in two open tabs. */
  chargedTwice: boolean;
  amountRefunded: number;
  /** What the customer has paid minus what was returned. */
  netPaid: number;
}

/** One booking on a departure, with the contact PII the admin needs. */
export interface AdminBooking {
  id: string;
  registrant_name: string;
  phone: string;
  email: string;
  participants_count: number;
  status: BookingStatus;
  total_amount: number;
  deposit_amount: number | null;
  cancellation_reason: string | null;
  created_at: string;
  payment: BookingPayment;
  /** The capability pay-link to send the customer — present only while the booking is `held`. */
  payLink: string | null;
}

/** Per-departure booking rollup for the bookings index. */
export interface DepartureBookingCounts {
  bookings: number;
  confirmed: number;
  participants: number; // seats occupied: confirmed + held
}

const BOOKING_COLUMNS =
  "id, registrant_name, phone, email, participants_count, status, " +
  "total_amount, deposit_amount, cancellation_reason, created_at, access_token, " +
  "payments(kind, amount, document_number, document_url)";

interface BookingRow {
  id: string;
  registrant_name: string;
  phone: string;
  email: string;
  participants_count: number;
  status: BookingStatus;
  total_amount: number;
  deposit_amount: number | null;
  cancellation_reason: string | null;
  created_at: string;
  access_token: string;
  /** The succeeded ledger rows only (see the query's filter), oldest first. */
  payments: PaymentRow[];
}

interface PaymentRow {
  kind: "deposit" | "balance" | "refund";
  amount: number;
  document_number: number | null;
  document_url: string | null;
}

function totalAmount(rows: PaymentRow[]): number {
  return rows.reduce((sum, row) => sum + Number(row.amount), 0);
}

/** Paid state + receipt from the ledger. Only a charge carries the receipt, never a refund (#22). */
function summarizePayments(
  payments: PaymentRow[],
  status: BookingStatus,
): BookingPayment {
  const charges = payments.filter((payment) => payment.kind !== "refund");
  const refunds = payments.filter((payment) => payment.kind === "refund");
  const latestCharge = charges.at(-1);
  const paid = latestCharge != null;
  const amountRefunded = totalAmount(refunds);
  return {
    paid,
    receiptNumber: latestCharge?.document_number ?? null,
    receiptUrl: latestCharge?.document_url ?? null,
    anomaly: paid && (status === "held" || status === "expired"),
    chargedTwice: charges.length > 1,
    amountRefunded,
    netPaid: totalAmount(charges) - amountRefunded,
  };
}

/** All bookings for one departure, oldest first, with payment/receipt state. Admin-only (RLS). */
export async function getBookingsForDeparture(
  departureId: string,
): Promise<AdminBooking[]> {
  if (!isUuidLike(departureId)) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(BOOKING_COLUMNS)
    .eq("departure_id", departureId)
    .eq("payments.status", "succeeded")
    .order("created_at", { ascending: true })
    .order("created_at", { referencedTable: "payments", ascending: true });

  if (error) {
    throw new Error(`Failed to load bookings: ${error.message}`);
  }
  const bookings = (data ?? []) as unknown as BookingRow[];

  return bookings.map((booking) => {
    // Keep the raw access_token internal — expose only the built pay-link (held bookings only).
    const { access_token, payments, ...rest } = booking;
    return {
      ...rest,
      payLink: payLinkForBooking(booking.status, access_token),
      payment: summarizePayments(payments, booking.status),
    };
  });
}

/**
 * Booking rollups keyed by departure_id, for the bookings index. Reads every booking (admin RLS)
 * and aggregates in memory.
 */
export async function getDepartureBookingCounts(): Promise<
  Map<string, DepartureBookingCounts>
> {
  const supabase = await createSupabaseServerClient();
  const rows = await fetchAllPages<{
    departure_id: string;
    participants_count: number;
    status: BookingStatus;
  }>(
    (from, to) =>
      supabase
        .from("bookings")
        .select("departure_id, participants_count, status")
        .order("id")
        .range(from, to),
    "Failed to load booking counts",
  );

  const counts = new Map<string, DepartureBookingCounts>();
  for (const row of rows) {
    const current = counts.get(row.departure_id) ?? {
      bookings: 0,
      confirmed: 0,
      participants: 0,
    };
    current.bookings += 1;
    if (row.status === "confirmed") current.confirmed += 1;
    if (row.status === "confirmed" || row.status === "held") {
      current.participants += row.participants_count;
    }
    counts.set(row.departure_id, current);
  }
  return counts;
}

/** Header info for a single departure's bookings page. */
export interface DepartureHeader {
  id: string;
  trail_name: string;
  date: string;
  departure_time: string | null;
  status: DepartureStatus;
  max_capacity: number;
}

export async function getDepartureHeader(
  id: string,
): Promise<DepartureHeader | null> {
  if (!isUuidLike(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("departures")
    .select("id, date, departure_time, status, max_capacity, trails(name)")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load departure ${id}: ${error.message}`);
  }
  if (!data) return null;

  const row = data as unknown as {
    id: string;
    date: string;
    departure_time: string | null;
    status: DepartureStatus;
    max_capacity: number;
    trails: { name: string } | null;
  };
  return {
    id: row.id,
    trail_name: row.trails?.name ?? "—",
    date: row.date,
    departure_time: row.departure_time,
    status: row.status,
    max_capacity: row.max_capacity,
  };
}
