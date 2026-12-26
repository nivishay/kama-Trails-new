import Link from "next/link";
import type { Metadata } from "next";
import { XCircle } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Return page — display only, never indexed (#45).
export const metadata: Metadata = {
  title: "התשלום לא הושלם",
  robots: { index: false, follow: false },
};

interface TokenBooking {
  departure_id: string;
  status: string;
  hold_expires_at: string | null;
}

/**
 * Resolve where "try again" should go. While the seats are still held, to the payment page of that
 * same booking: registering again would compete with the customer's own held seats, and the last
 * ones would look sold out. Otherwise back to the departure's checkout.
 */
async function retryHref(token: string | undefined): Promise<string> {
  if (!token) return "/trails";
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("get_booking_by_token", {
    p_access_token: token,
  });
  const booking = (data as TokenBooking[] | null)?.[0];
  if (!booking) return "/trails";

  const stillHeld =
    booking.status === "held" &&
    booking.hold_expires_at !== null &&
    new Date(booking.hold_expires_at) > new Date();
  return stillHeld
    ? `/checkout/pay/${token}`
    : `/checkout?departure=${booking.departure_id}`;
}

export default async function CheckoutFailedPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const href = await retryHref(token);

  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="rounded-xl border border-border bg-card p-8 text-center shadow-sm">
        <XCircle className="mx-auto size-12 text-destructive" />
        <h1 className="mt-3 text-2xl font-bold text-ink">התשלום לא הושלם</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          לא בוצע חיוב. אפשר לנסות שוב, המקום שמור לכם לזמן קצר.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <Link
            href={href}
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            לנסות שוב
          </Link>
          <Link href="/contact" className="text-sm text-primary underline">
            צריכים עזרה? צרו קשר
          </Link>
        </div>
      </div>
    </main>
  );
}
