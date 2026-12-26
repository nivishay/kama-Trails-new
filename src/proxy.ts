import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const LOGIN_PATH = "/admin/login";

/**
 * Refreshes the Supabase auth session on every matched request (required for SSR
 * auth to work) and gates the admin area: an unauthenticated visitor to any
 * /admin route except the login page is bounced to the login page.
 *
 * Authentication only — the admin *role* check (is_admin / profiles.role) lives
 * in the dashboard layout, where a DB read is cheap; RLS is the real backstop.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // getClaims() refreshes an expired session like getUser(), but verifies the token's signature
  // locally when the project signs with asymmetric keys, sparing every admin click a round trip to
  // the auth server. (With a legacy shared secret it falls back to getUser() by itself.)
  const { data } = await supabase.auth.getClaims();

  const { pathname } = request.nextUrl;
  const isLogin = pathname === LOGIN_PATH;

  if (!data?.claims && !isLogin) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = LOGIN_PATH;
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*"],
};
