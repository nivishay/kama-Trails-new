import { israelTodayIso } from "@/lib/format/timezone";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all-pages";

/** Headline counts for the dashboard home tiles. */
export interface AdminStats {
  upcomingDepartures: number;
  confirmedBookings: number;
  confirmedParticipants: number;
  newLeads: number;
}

export async function getAdminStats(): Promise<AdminStats> {
  const supabase = await createSupabaseServerClient();
  const [upcoming, confirmed, leads] = await Promise.all([
    supabase
      .from("departures")
      .select("*", { count: "exact", head: true })
      .gte("date", israelTodayIso())
      .eq("status", "open"),
    fetchAllPages<{ participants_count: number }>(
      (from, to) =>
        supabase
          .from("bookings")
          .select("participants_count")
          .eq("status", "confirmed")
          .order("id")
          .range(from, to),
      "Failed to load stats",
    ),
    supabase
      .from("leads")
      .select("*", { count: "exact", head: true })
      .eq("status", "new"),
  ]);

  const firstError = upcoming.error ?? leads.error;
  if (firstError) {
    throw new Error(`Failed to load stats: ${firstError.message}`);
  }

  return {
    upcomingDepartures: upcoming.count ?? 0,
    confirmedBookings: confirmed.length,
    confirmedParticipants: confirmed.reduce(
      (sum, row) => sum + row.participants_count,
      0,
    ),
    newLeads: leads.count ?? 0,
  };
}
