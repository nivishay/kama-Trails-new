import type { SupabaseClient } from "@supabase/supabase-js";
import { BlackCanyonError } from "./errors";

// The one place that talks to Supabase for writes. The client is INJECTED (a signed-in admin
// client in the app, a test client in integration tests) — never a global or the service role.

/** Call an RPC and return its row, or throw a BlackCanyonError. */
export async function callRpc<Row>(
  client: SupabaseClient,
  functionName: string,
  args: Record<string, unknown>,
): Promise<Row> {
  const { data, error } = await client.rpc(functionName, args);
  if (error) throw new BlackCanyonError(error.message, error.code);
  return data as Row;
}

/** Unwrap a query result or throw with the failing action named (the message holds no row data). */
export function unwrapQuery<Row>(
  result: {
    data: Row | null;
    error: { message: string; code?: string } | null;
  },
  action: string,
): Row {
  if (result.error) {
    throw new BlackCanyonError(
      `${action}: ${result.error.message}`,
      result.error.code,
    );
  }
  return result.data as Row;
}
