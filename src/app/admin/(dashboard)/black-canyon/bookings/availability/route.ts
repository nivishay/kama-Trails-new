import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { statusLabel, summarizeDay } from "@/lib/admin/black-canyon/attention";
import { validIsoDate } from "@/lib/admin/black-canyon/form-parsing";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import {
  fetchBusinessRules,
  fetchTourDay,
} from "@/lib/admin/black-canyon/queries";
import type { StatusLabel } from "@/lib/admin/black-canyon/types";

// Feeds the live availability strip on the new-booking form. Admin-only: it needs a signed-in
// user, and RLS hides the data from anyone who is not an admin.

export interface AvailabilityResponse {
  exists: boolean;
  approved?: number;
  committed?: number;
  balance?: number;
  pill?: StatusLabel;
}

export async function GET(request: Request) {
  const day = validIsoDate(new URL(request.url).searchParams.get("day") ?? "");
  if (!day) {
    return NextResponse.json({ error: "invalid day" }, { status: 400 });
  }

  const client = await createSupabaseServerClient();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const tourDay = await fetchTourDay(client, day);
  if (!tourDay) {
    return NextResponse.json({ exists: false } satisfies AvailabilityResponse, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const today = israelTodayIso();
  const summary = summarizeDay(
    tourDay,
    today,
    await fetchBusinessRules(client),
  );
  const body: AvailabilityResponse = {
    exists: true,
    approved: summary.approved,
    committed: summary.committed,
    balance: summary.balance,
    pill: statusLabel(summary, today),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
