import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSignedInAdmin } from "./admin-guard";

interface FakeOptions {
  user?: { id: string } | null;
  authError?: boolean;
  role?: string | null;
  profileError?: boolean;
}

// Only the calls the guard makes are faked: auth.getUser() and from("profiles").select().eq().maybeSingle().
function fakeClient(options: FakeOptions): SupabaseClient {
  return {
    auth: {
      getUser: async () => ({
        data: {
          user: options.user === undefined ? { id: "u1" } : options.user,
        },
        error: options.authError ? { message: "bad token" } : null,
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              options.role === null ? null : { role: options.role ?? "admin" },
            error: options.profileError ? { message: "boom" } : null,
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;
}

describe("isSignedInAdmin", () => {
  it("accepts a signed-in user with the admin role", async () => {
    expect(await isSignedInAdmin(fakeClient({}))).toBe(true);
  });

  it("rejects an anonymous visitor", async () => {
    expect(await isSignedInAdmin(fakeClient({ user: null }))).toBe(false);
  });

  it("rejects a signed-in non-admin", async () => {
    expect(await isSignedInAdmin(fakeClient({ role: "customer" }))).toBe(false);
  });

  it("rejects a user with no profile row", async () => {
    expect(await isSignedInAdmin(fakeClient({ role: null }))).toBe(false);
  });

  it("fails closed when the auth server errors", async () => {
    expect(await isSignedInAdmin(fakeClient({ authError: true }))).toBe(false);
  });

  it("fails closed when the profile lookup errors", async () => {
    expect(await isSignedInAdmin(fakeClient({ profileError: true }))).toBe(
      false,
    );
  });
});
