import type { SupabaseClient } from "@supabase/supabase-js";

// Server actions and route handlers are separate HTTP endpoints: the layout's admin check does
// NOT cover them. Every one calls this first. It is defence in depth — the RPCs and RLS policies
// still refuse non-admins on their own — but it fails closed with a clear error before any work.

const ADMIN_ROLE = "admin";

/**
 * True only for a signed-in user whose profile role is 'admin'. `getUser()` asks the auth server
 * (it does not trust the cookie's contents), and any error counts as "not an admin".
 */
export async function isSignedInAdmin(
  client: SupabaseClient,
): Promise<boolean> {
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return false;

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  return !profileError && profile?.role === ADMIN_ROLE;
}
