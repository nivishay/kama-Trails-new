import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSignedInAdmin } from "@/lib/admin/black-canyon/admin-guard";

export const NOT_ALLOWED_MESSAGE = "אין הרשאה לבצע את הפעולה. התחברו מחדש.";

/** A server-side client for a verified admin, or null. Call first in every action / route handler. */
export async function adminClientOrNull(): Promise<SupabaseClient | null> {
  const client = await createSupabaseServerClient();
  return (await isSignedInAdmin(client)) ? client : null;
}
