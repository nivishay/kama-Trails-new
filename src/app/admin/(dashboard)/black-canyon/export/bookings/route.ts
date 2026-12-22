import { NextResponse } from "next/server";
import { adminClientOrNull } from "../../admin-client";
import { readBookingFilters } from "@/lib/admin/black-canyon/booking-filters";
import { bookingsCsv, bookingsCsvFilename } from "@/lib/admin/black-canyon/csv";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import {
  fetchAbsenceReasons,
  fetchBookings,
} from "@/lib/admin/black-canyon/queries";

// CSV of the bookings, with the same filters as the list. It holds customer names and phones, so:
// verified admin only (403 otherwise, before any query), never cached, never sniffed as HTML, and
// every cell is formula-neutralized in csv.ts. Errors say nothing about the data.

export async function GET(request: Request) {
  const client = await adminClientOrNull();
  if (!client) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readBookingFilters(params);
  const today = israelTodayIso();

  const [bookings, reasons] = await Promise.all([
    fetchBookings(client, {
      search: filters.search,
      seatStatus: filters.seatStatus,
      fromDate: filters.upcomingOnly ? today : undefined,
    }),
    fetchAbsenceReasons(client),
  ]);
  const reasonNames = new Map(
    reasons.map((reason) => [reason.id, reason.name]),
  );

  return new Response(bookingsCsv(bookings, reasonNames), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${bookingsCsvFilename(today)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
