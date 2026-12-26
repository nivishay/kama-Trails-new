import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isUuidLike } from "@/lib/ids";
import { fetchCustomerList, type CustomerListPage } from "./customer-list";

// Admin Customers view (SBC) — the deduplicated Customer list with per-person history
// (DECISIONS #56, issue #34). Read-only slice: list + search by phone/email/name, and a
// per-customer detail aggregating their bookings, leads and marketing-consent state. Admin
// RLS gates every read (the customers table is admin-only).

export type MarketingConsentSource =
  "checkout" | "lead_form" | "import" | "admin" | null;

/** The full per-customer detail: contact + consent + their bookings and leads. */
export interface CustomerDetail {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  marketing_opt_in: boolean;
  marketing_consent_at: string | null;
  marketing_consent_source: MarketingConsentSource;
  needs_review: boolean;
  review_note: string | null;
  created_at: string;
  bookings: CustomerBooking[];
  leads: CustomerLead[];
}

export interface CustomerBooking {
  id: string;
  trail_name: string;
  trip_date: string | null;
  participants_count: number;
  total_amount: number;
  status: string;
  created_at: string;
}

export interface CustomerLead {
  id: string;
  message: string | null;
  status: string;
  created_at: string;
}

/** A page of the deduplicated customer list, optionally filtered by a name/email/phone search. */
export async function listCustomers(options: {
  search?: string;
  page?: number;
}): Promise<CustomerListPage> {
  return fetchCustomerList(await createSupabaseServerClient(), options);
}

/** One customer with their full bookings + leads history, or null if not found. */
export async function getCustomerDetail(
  id: string,
): Promise<CustomerDetail | null> {
  if (!isUuidLike(id)) return null;
  const supabase = await createSupabaseServerClient();

  const { data: customer, error } = await supabase
    .from("customers")
    .select(
      "id, full_name, phone, email, marketing_opt_in, marketing_consent_at, " +
        "marketing_consent_source, needs_review, review_note, created_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load customer ${id}: ${error.message}`);
  }
  if (!customer) return null;

  const [bookings, leads] = await Promise.all([
    supabase
      .from("bookings")
      .select(
        "id, trail_name, trip_date, participants_count, total_amount, status, created_at",
      )
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("leads")
      .select("id, message, status, created_at")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (bookings.error) {
    throw new Error(`Failed to load bookings: ${bookings.error.message}`);
  }
  if (leads.error) {
    throw new Error(`Failed to load leads: ${leads.error.message}`);
  }

  return {
    ...(customer as unknown as Omit<CustomerDetail, "bookings" | "leads">),
    bookings: (bookings.data ?? []) as unknown as CustomerBooking[],
    leads: (leads.data ?? []) as unknown as CustomerLead[],
  };
}
