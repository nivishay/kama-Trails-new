import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchActiveBookings, fetchDebtReservations } from "./queries";

const SERVER_ROW_CAP = 1000;

/** A client over `total` rows that, like PostgREST, never returns more than the cap per request. */
function cappedClient(total: number): SupabaseClient {
  const rows = Array.from({ length: total }, (_, index) => ({
    id: String(index),
    day: { date: "2027-01-01" },
  }));
  const query = {
    select: () => query,
    in: () => query,
    order: () => query,
    range: async (from: number, to: number) => ({
      data: rows.slice(from, Math.min(to + 1, from + SERVER_ROW_CAP)),
      error: null,
    }),
  };
  return { from: () => query } as unknown as SupabaseClient;
}

// Regression: a single capped request silently dropped rows and understated the debts.
describe.each([
  ["fetchActiveBookings", fetchActiveBookings],
  ["fetchDebtReservations", fetchDebtReservations],
])("%s", (_name, fetchRows) => {
  it.each([0, 1, 1000, 2300])("returns all %i rows", async (total) => {
    const rows = await fetchRows(cappedClient(total));

    expect(new Set(rows.map((row) => row.id)).size).toBe(total);
  });
});
