import type { SupabaseClient } from "@supabase/supabase-js";

// Server actions and route handlers are separate HTTP endpoints: the layout's admin check does
// NOT cover them. Every one calls this first. It is defence in depth — the RPCs and RLS policies
// still refuse non-admins on their own — but it fails closed with a clear error before any work.

/**
 * True only for a signed-in admin. One round trip: PostgREST verifies the session token, and
 * is_admin() reads the live role, so a demotion applies at once. Any error counts as "not an admin".
 */
export async function isSignedInAdmin(
  client: SupabaseClient,
): Promise<boolean> {
  const { data, error } = await client.rpc("is_admin");
  return !error && data === true;
}
