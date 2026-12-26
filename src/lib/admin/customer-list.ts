import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCustomerSearchOr } from "./customer-search";
import { fetchPage, type Page } from "./paging";

// Takes the client as an argument (no Next.js import) so it can be tested against a real database.

/** A customer row in the list, with rollup counts of their history. */
export interface CustomerListItem {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  marketing_opt_in: boolean;
  needs_review: boolean;
  created_at: string;
  bookings_count: number;
  leads_count: number;
}

// The database counts the history. Sending the customer ids back in a second request put them all
// in its URL, which the API gateway rejects (414) at roughly 200 customers, crashing the page.
const CUSTOMER_LIST_SELECT =
  "id, full_name, phone, email, marketing_opt_in, needs_review, created_at, " +
  "bookings(count), leads(count)";

type EmbeddedCount = { count: number }[];

type CustomerRow = Omit<CustomerListItem, "bookings_count" | "leads_count"> & {
  bookings: EmbeddedCount;
  leads: EmbeddedCount;
};

export interface CustomerListPage extends Page<CustomerListItem> {
  /** Customers flagged for review among all the matches, not just this page. */
  flaggedTotal: number;
}

/**
 * One page of the customers matching the search (of all of them without one). Customers flagged for
 * review (cross-match conflict) sort first so the admin sees them.
 */
export async function fetchCustomerList(
  client: SupabaseClient,
  { search, page = 1 }: { search?: string; page?: number } = {},
): Promise<CustomerListPage> {
  const searchFilter = search ? buildCustomerSearchOr(search) : null;

  const flaggedQuery = client
    .from("customers")
    .select("id", { count: "exact", head: true })
    .eq("needs_review", true);

  const [result, flagged] = await Promise.all([
    fetchPage<CustomerRow>(
      (from, to) => {
        const query = client
          .from("customers")
          .select(CUSTOMER_LIST_SELECT, { count: "exact" });
        return (searchFilter ? query.or(searchFilter) : query)
          .order("needs_review", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to);
      },
      page,
      "Failed to load customers",
    ),
    searchFilter ? flaggedQuery.or(searchFilter) : flaggedQuery,
  ]);
  if (flagged.error) {
    throw new Error(
      `Failed to count flagged customers: ${flagged.error.message}`,
    );
  }

  return {
    ...result,
    rows: result.rows.map(({ bookings, leads, ...customer }) => ({
      ...customer,
      bookings_count: bookings[0]?.count ?? 0,
      leads_count: leads[0]?.count ?? 0,
    })),
    flaggedTotal: flagged.count ?? 0,
  };
}
