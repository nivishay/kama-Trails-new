import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addReservation,
  cancelByAuthority,
  createBooking,
  fullCancel,
  partialCancel,
  recordAttendance,
} from "@/lib/admin/black-canyon/operations";
import {
  fetchAbsenceReasons,
  fetchActiveBookings,
  fetchBusinessRules,
  fetchRecentDayChanges,
  fetchTourDay,
  fetchTourDays,
} from "@/lib/admin/black-canyon/queries";
import { seatCounts } from "@/lib/admin/black-canyon/capacity";
import { addDays } from "@/lib/admin/black-canyon/iso-dates";
import { adminSession, createTourDay, randomIsoDate } from "./helpers";

// The reads the screens use must return exactly the shapes the pure logic takes.

let client: SupabaseClient;
beforeAll(async () => {
  client = await adminSession();
});

async function book(day: string, participants: number, extra = {}) {
  return createBooking(client, {
    day,
    contactName: "דנה כהן",
    phone: "+972500000101",
    participants,
    seatStatus: "confirmed",
    ...extra,
  });
}

describe("fetchTourDay", () => {
  it("returns reservations (with changes/payments) and tours (with bookings)", async () => {
    const date = randomIsoDate(4000, 8000);
    await addReservation(client, date, { seats: 20 });
    await book(date, 6);

    const day = await fetchTourDay(client, date);

    expect(day?.date).toBe(date);
    expect(day?.reservations).toHaveLength(1);
    expect(day?.reservations[0]).toMatchObject({
      changes: [],
      payments: [],
      seats_approved: 20,
    });
    expect(day?.tours).toHaveLength(1);
    expect(day?.tours[0].bookings).toHaveLength(1);
    expect(seatCounts(day!)).toMatchObject({
      approved: 20,
      committed: 6,
      balance: 14,
    });
  });

  it("returns null when no tour runs that day", async () => {
    expect(await fetchTourDay(client, randomIsoDate(4000, 8000))).toBeNull();
  });

  it("returns money as numbers, not strings", async () => {
    const date = randomIsoDate(4000, 8000);
    await book(date, 2, { priceTotal: 500.5, amountPaid: 100 });

    const day = await fetchTourDay(client, date);

    expect(day?.tours[0].bookings[0]).toMatchObject({
      price_total: 500.5,
      amount_paid: 100,
    });
  });
});

describe("fetchTourDays", () => {
  it("returns the days in range, oldest first", async () => {
    const first = randomIsoDate(2200, 2300);
    const second = addDays(first, 5);
    await addReservation(client, second, { seats: 5 });
    await addReservation(client, first, { seats: 5 });

    const days = await fetchTourDays(client, {
      from: first,
      to: addDays(second, 1),
    });

    expect(days.map((day) => day.date)).toEqual([first, second]);
  });

  it("includes both ends of the range", async () => {
    const date = randomIsoDate(2400, 2500);
    await addReservation(client, date, { seats: 5 });

    const days = await fetchTourDays(client, { from: date, to: date });

    expect(days).toHaveLength(1);
  });

  it("returns an empty list when nothing is in range", async () => {
    const date = randomIsoDate(2600, 2700);

    expect(
      await fetchTourDays(client, { from: date, to: addDays(date, 3) }),
    ).toEqual([]);
  });
});

describe("fetchBusinessRules / fetchAbsenceReasons", () => {
  it("returns the rules row", async () => {
    const rules = await fetchBusinessRules(client);

    expect(rules.cancellation_days_before).toBe(7);
    expect(rules).toHaveProperty("booking_retention_months");
  });

  it("returns the six default absence reasons in order", async () => {
    const reasons = await fetchAbsenceReasons(client);

    expect(reasons.slice(0, 2).map((reason) => reason.name)).toEqual([
      "מזג אוויר",
      "מחלה",
    ]);
    expect(reasons.length).toBeGreaterThanOrEqual(6);
  });
});

describe("fetchActiveBookings", () => {
  it("returns held and confirmed bookings only", async () => {
    const date = randomIsoDate(4000, 8000);
    const confirmed = await book(date, 2);
    const held = await book(date, 2, { seatStatus: "held" });
    const inquiry = await book(date, 2, { seatStatus: "inquiry" });
    const cancelled = await book(date, 2);
    await fullCancel(client, cancelled.id);

    const ids = (await fetchActiveBookings(client)).map(
      (booking) => booking.id,
    );

    expect(ids).toContain(confirmed.id);
    expect(ids).toContain(held.id);
    expect(ids).not.toContain(inquiry.id);
    expect(ids).not.toContain(cancelled.id);
  });
});

describe("fetchRecentDayChanges", () => {
  it("narrates the day's changes, newest first, with the acting admin", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, {
      seats: 20,
      reference: "A-17",
    });
    const booking = await book(date, 5, { contactName: "דנה" });
    await partialCancel(client, booking.id, 3);
    await cancelByAuthority(client, reservation.id);

    const day = (await fetchTourDay(client, date))!;
    const entries = await fetchRecentDayChanges(client, day);

    expect(entries.map((entry) => entry.text)).toEqual([
      "תיאום A-17: בוטל על ידי הרשות",
      "דנה: ביטול חלקי 5 ← 3",
      "נוספה הזמנה: דנה, 5 משתתפים",
      "נוסף תיאום A-17 (מקורי, 20 מקומות)",
    ]);
    expect(entries[0].user).toContain("@");
  });

  it("narrates recorded attendance", async () => {
    const date = randomIsoDate(1900, 1990);
    const booking = await book(date, 4, { contactName: "דנה" });
    await recordAttendance(client, booking.id, { attended: 3 });

    const entries = await fetchRecentDayChanges(
      client,
      (await fetchTourDay(client, date))!,
    );

    expect(entries[0].text).toBe("דנה: הגיעו 3 מתוך 4");
  });

  it("respects the limit", async () => {
    const date = randomIsoDate(4000, 8000);
    const booking = await book(date, 9);
    for (const count of [8, 7, 6, 5])
      await partialCancel(client, booking.id, count);

    const entries = await fetchRecentDayChanges(
      client,
      (await fetchTourDay(client, date))!,
      2,
    );

    expect(entries).toHaveLength(2);
  });

  it("is empty for a day with no bookings or reservations", async () => {
    const day = await createTourDay();

    const entries = await fetchRecentDayChanges(
      client,
      (await fetchTourDay(client, day.date))!,
    );

    expect(entries).toEqual([]);
  });
});
