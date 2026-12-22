import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSignedInAdmin } from "./admin-guard";

function clientAnswering(data: unknown, error: object | null = null) {
  return { rpc: async () => ({ data, error }) } as unknown as SupabaseClient;
}

// The real is_admin() answer per kind of user is covered in security.integration.test.ts.
describe("isSignedInAdmin", () => {
  it("accepts only an explicit yes from the database", async () => {
    expect(await isSignedInAdmin(clientAnswering(true))).toBe(true);
  });

  it.each([false, null, "true", 1])("rejects the answer %j", async (answer) => {
    expect(await isSignedInAdmin(clientAnswering(answer))).toBe(false);
  });

  it("fails closed when the call errors", async () => {
    const client = clientAnswering(true, { message: "bad token" });
    expect(await isSignedInAdmin(client)).toBe(false);
  });
});
