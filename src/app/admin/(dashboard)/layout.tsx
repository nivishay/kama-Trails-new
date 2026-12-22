import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isSignedInAdmin } from "@/lib/admin/black-canyon/admin-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AdminSidebar } from "./admin-sidebar";

/**
 * Guards every dashboard page: requires an authenticated admin
 * (profiles.role = 'admin'). Middleware already bounced anonymous visitors; this
 * adds the role check. RLS is the real backstop — a non-admin session can read no
 * admin data even if this check were bypassed.
 */
export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const supabase = await createSupabaseServerClient();

  // In parallel, so the check costs one round trip. is_admin() reads the live role in the database.
  const [{ data: auth }, isAdmin] = await Promise.all([
    supabase.auth.getClaims(),
    isSignedInAdmin(supabase),
  ]);
  if (!auth?.claims || !isAdmin) redirect("/admin/login");

  return (
    <div className="flex min-h-screen flex-col bg-muted/40 md:flex-row">
      <AdminSidebar email={auth.claims.email ?? ""} />
      <div className="min-w-0 flex-1">
        <main className="mx-auto max-w-6xl px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
