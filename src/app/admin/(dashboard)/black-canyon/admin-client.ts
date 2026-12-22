import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSignedInAdmin } from "@/lib/admin/black-canyon/admin-guard";
import { attempt, failed, type BlackCanyonFormState } from "./action-helpers";
import { redirectWithNotice } from "./flash-redirect";
import { BLACK_CANYON_ROOT } from "./paths";

export const NOT_ALLOWED_MESSAGE = "אין הרשאה לבצע את הפעולה. התחברו מחדש.";

/** A server-side client for a verified admin, or null. The only way actions and routes get one. */
export async function adminClientOrNull(): Promise<SupabaseClient | null> {
  const client = await createSupabaseServerClient();
  return (await isSignedInAdmin(client)) ? client : null;
}

type AdminOperation = (client: SupabaseClient) => Promise<unknown>;

/** Runs a write as a verified admin and refreshes the section. Null, or the message to show. */
export async function runAsAdmin(
  operation: AdminOperation,
): Promise<string | null> {
  const client = await adminClientOrNull();
  if (!client) return NOT_ALLOWED_MESSAGE;
  const error = await attempt(() => operation(client));
  if (!error) revalidatePath(BLACK_CANYON_ROOT, "layout");
  return error;
}

/** The usual end of a form action: save, then land on `path` with a confirmation banner. */
export async function saveAndRedirect(
  operation: AdminOperation,
  path: string,
  notice: string,
): Promise<BlackCanyonFormState> {
  const error = await runAsAdmin(operation);
  return error ? failed(error) : redirectWithNotice(path, notice);
}
