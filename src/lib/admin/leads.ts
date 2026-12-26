import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchPage, type Page } from "./paging";

// Reads for the leads inbox (פניות) — contact-form submissions (DECISIONS #10). Admin-only (RLS).

export type LeadStatus = "new" | "contacted" | "closed";

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  status: LeadStatus;
  created_at: string;
}

const LEAD_COLUMNS = "id, name, email, phone, message, status, created_at";

/** One page of the leads, newest first. */
export async function getLeads(page: number): Promise<Page<Lead>> {
  const supabase = await createSupabaseServerClient();
  return fetchPage<Lead>(
    (from, to) =>
      supabase
        .from("leads")
        .select(LEAD_COLUMNS, { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    page,
    "Failed to load leads",
  );
}
