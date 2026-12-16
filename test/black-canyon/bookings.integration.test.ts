import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createBooking,
  fullCancel,
  partialCancel,
  recordAttendance,
  updateBooking,
} from "@/lib/admin/black-canyon/operations";
import { fetchTourDay } from "@/lib/admin/black-canyon/queries";
import { seatCounts } from "@/lib/admin/black-canyon/capacity";
import { BlackCanyonError, userMessage } from "@/lib/admin/black-canyon/errors";
import {
  admin,
  adminSession,
  createReservation,
  createTourDay,
  randomIsoDate,
} from "./helpers";

// Customer-booking writes (design §6; port of Django operations.py create/partial/full cancel and
// attendance), exercised through the real data layer as a signed-in admin.

const PHONE = "+972500000101";

let client: SupabaseClient;
beforeAll(async () => {
  client = await adminSession();
});

async function newBooking(day: string, participants = 4, extra = {}) {
  return createBooking(client, {
    day,
    contactName: "לקוח בדיקה",
    phone: PHONE,
    participants,
    ...extra,
  });
}

async function committedOn(date: string) {
  const day = await fetchTourDay(client, date);
  return seatCounts(day!);
}

describe("createBooking", () => {
  it("creates the day and its default tour on first use", async () => {
    const date = randomIsoDate(4000, 8000);

    const booking = await newBooking(date, 3);

    const { data: days } = await admin
      .from("bc_tour_days")
      .select("id")
      .eq("date", date);
    expect(days).toHaveLength(1);
    const { data: tours } = await admin
      .from("bc_tours")
      .select("id")
      .eq("tour_day_id", days![0].id);
    expect(tours).toHaveLength(1);
    expect(booking.tour_id).toBe(tours![0].id);
  });

  it("reuses an existing day and does not duplicate its tour", async () => {
    const day = await createTourDay();

    await newBooking(day.date);
    await newBooking(day.date);

    const { data: tours } = await admin
      .from("bc_tours")
      .select("id")
      .eq("tour_day_id", day.id);
    expect(tours).toHaveLength(1);
  });

  it("sets original participants once and applies the defaults", async () => {
    const day = await createTourDay();

    const booking = await newBooking(day.date, 5);

    expect(booking).toMatchObject({
      participants: 5,
      original_participants: 5,
      seat_status: "held",
      payment_status: "unpaid",
      amount_paid: 0,
      source: "phone",
      notes: "",
      attended_count: null,
    });
  });

  it("stores the values it was given", async () => {
    const day = await createTourDay();

    const booking = await newBooking(day.date, 2, {
      seatStatus: "confirmed",
      paymentStatus: "deposit",
      priceTotal: 700,
      amountPaid: 200,
      source: "whatsapp",
      notes: "אלרגיה",
    });

    expect(booking).toMatchObject({
      seat_status: "confirmed",
      payment_status: "deposit",
      price_total: 700,
      amount_paid: 200,
      source: "whatsapp",
      notes: "אלרגיה",
    });
  });

  it("rejects a phone with fewer than 9 digits", async () => {
    const day = await createTourDay();

    await expect(
      newBooking(day.date, 2, { phone: "12345678" }),
    ).rejects.toThrow("מספר הטלפון קצר מדי.");
  });

  it("rejects a blank contact name", async () => {
    const day = await createTourDay();

    await expect(
      newBooking(day.date, 2, { contactName: "   " }),
    ).rejects.toThrow("חסר שם איש קשר.");
  });

  it.each([0, -1])("rejects %i participants", async (participants) => {
    const day = await createTourDay();

    await expect(newBooking(day.date, participants)).rejects.toThrow(
      "המשתתפים",
    );
  });

  it("does not create the day when validation fails", async () => {
    const date = randomIsoDate(4000, 8000);

    await expect(newBooking(date, 2, { phone: "1" })).rejects.toThrow();

    const { data } = await admin
      .from("bc_tour_days")
      .select("id")
      .eq("date", date);
    expect(data).toEqual([]);
  });

  it("raises an error whose message is safe to show", async () => {
    const day = await createTourDay();

    const error = await newBooking(day.date, 2, { phone: "1" }).catch(
      (caught) => caught,
    );

    expect(error).toBeInstanceOf(BlackCanyonError);
    expect(userMessage(error)).toBe("מספר הטלפון קצר מדי.");
  });
});

describe("updateBooking", () => {
  it("changes only the fields it is given", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3, {
      notes: "מקורי",
      priceTotal: 500,
    });

    const updated = await updateBooking(client, booking.id, {
      contactName: "שם חדש",
    });

    expect(updated).toMatchObject({
      contact_name: "שם חדש",
      notes: "מקורי",
      price_total: 500,
      participants: 3,
    });
  });

  it("can clear the price back to not-set", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3, { priceTotal: 500 });

    const updated = await updateBooking(client, booking.id, {
      priceTotal: null,
    });

    expect(updated.price_total).toBeNull();
  });

  it("moves a booking to another day, creating it if needed", async () => {
    const from = await createTourDay();
    const booking = await newBooking(from.date, 3);
    const target = randomIsoDate(4000, 8000);

    const moved = await updateBooking(client, booking.id, { day: target });

    const day = await fetchTourDay(client, target);
    expect(day?.tours[0].id).toBe(moved.tour_id);
    expect(moved.tour_id).not.toBe(booking.tour_id);
    expect((await committedOn(from.date)).committed).toBe(0);
    expect((await committedOn(target)).committed).toBe(3);
  });

  it("refuses to change the participant count (use cancel instead)", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);

    const attempt = client.rpc("bc_update_booking", {
      p_id: booking.id,
      p_fields: { participants: 9 },
    });

    expect((await attempt).error?.message).toContain(
      "לשינוי כמות השתמשו בביטול.",
    );
  });

  it("keeps a cancelled booking cancelled unless the status is sent", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);
    await fullCancel(client, booking.id);

    const stillCancelled = await updateBooking(client, booking.id, {
      notes: "הערה",
    });
    expect(stillCancelled.seat_status).toBe("cancelled");

    const reopened = await updateBooking(client, booking.id, {
      seatStatus: "held",
    });
    expect(reopened.seat_status).toBe("held");
  });

  it("can cancel through the edit form", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);

    const updated = await updateBooking(client, booking.id, {
      seatStatus: "cancelled",
    });

    expect(updated.seat_status).toBe("cancelled");
  });

  it("validates the phone when it is changed", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);

    await expect(
      updateBooking(client, booking.id, { phone: "123" }),
    ).rejects.toThrow("קצר מדי");
  });

  it("fails clearly for a booking that does not exist", async () => {
    await expect(
      updateBooking(client, "00000000-0000-0000-0000-000000000000", {
        notes: "x",
      }),
    ).rejects.toThrow("ההזמנה לא נמצאה.");
  });
});

describe("partialCancel", () => {
  it("reduces committed seats only, never the INPA's approved seats", async () => {
    const day = await createTourDay();
    await createReservation(day.id, {
      status: "confirmed",
      seats_approved: 20,
    });
    const booking = await newBooking(day.date, 3, { seatStatus: "confirmed" });

    const reduced = await partialCancel(client, booking.id, 2);

    expect(reduced).toMatchObject({
      participants: 2,
      original_participants: 3,
    });
    expect(await committedOn(day.date)).toMatchObject({
      committed: 2,
      approved: 20,
      balance: 18,
    });
  });

  it("keeps the previous value in the audit history", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);

    await partialCancel(client, booking.id, 2);

    const { data } = await admin
      .from("bc_audit_log")
      .select("old_row, new_row")
      .eq("row_id", booking.id)
      .order("id", { ascending: false })
      .limit(1);
    expect(data![0].old_row).toMatchObject({ participants: 3 });
    expect(data![0].new_row).toMatchObject({ participants: 2 });
  });

  it.each([3, 0, -1, 4])(
    "rejects a new count of %i for a booking of 3",
    async (requested) => {
      const day = await createTourDay();
      const booking = await newBooking(day.date, 3);

      await expect(
        partialCancel(client, booking.id, requested),
      ).rejects.toThrow("הכמות החדשה צריכה להיות בין 1 ל־2.");
    },
  );

  it("rejects a partial cancellation of an already cancelled booking", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 3);
    await fullCancel(client, booking.id);

    await expect(partialCancel(client, booking.id, 1)).rejects.toThrow(
      "ההזמנה כבר בוטלה.",
    );
  });

  it("clamps an earlier attendance count to the new participants", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 5);
    await recordAttendance(client, booking.id, { attended: 5 });

    const reduced = await partialCancel(client, booking.id, 3);

    expect(reduced.attended_count).toBe(3);
  });

  it("leaves an unrecorded attendance unrecorded", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 5);

    const reduced = await partialCancel(client, booking.id, 3);

    expect(reduced.attended_count).toBeNull();
  });

  it("applies two concurrent reductions one after the other (no lost update)", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 6);

    const results = await Promise.allSettled([
      partialCancel(client, booking.id, 4),
      partialCancel(client, booking.id, 3),
    ]);

    // Serialized by the row lock: either order is valid, but the end state must be one of the
    // two requested counts and both calls must have succeeded or the second been range-checked.
    const { data } = await admin
      .from("bc_bookings")
      .select("participants")
      .eq("id", booking.id);
    expect([3, 4]).toContain(data![0].participants);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
  });
});

describe("fullCancel", () => {
  it("frees the committed seats", async () => {
    const day = await createTourDay();
    await createReservation(day.id, {
      status: "confirmed",
      seats_approved: 20,
    });
    const booking = await newBooking(day.date, 5, { seatStatus: "confirmed" });

    const cancelled = await fullCancel(client, booking.id);

    expect(cancelled.seat_status).toBe("cancelled");
    expect(await committedOn(day.date)).toMatchObject({
      committed: 0,
      approved: 20,
    });
  });

  it("is idempotent and writes no second history row", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 5);
    await fullCancel(client, booking.id);
    const { count: before } = await admin
      .from("bc_audit_log")
      .select("id", { count: "exact", head: true })
      .eq("row_id", booking.id);

    const again = await fullCancel(client, booking.id);

    const { count: after } = await admin
      .from("bc_audit_log")
      .select("id", { count: "exact", head: true })
      .eq("row_id", booking.id);
    expect(again.seat_status).toBe("cancelled");
    expect(after).toBe(before);
  });
});

describe("recordAttendance", () => {
  it("stores how many came and why the others did not", async () => {
    const day = await createTourDay(1900, 1990);
    const booking = await newBooking(day.date, 4);
    const { data: reasons } = await admin
      .from("bc_absence_reasons")
      .select("id, name");
    const illness = reasons!.find((reason) => reason.name === "מחלה")!;

    const recorded = await recordAttendance(client, booking.id, {
      attended: 2,
      absenceReasonId: illness.id,
      absenceNote: "שניים חולים",
    });

    expect(recorded).toMatchObject({
      attended_count: 2,
      absence_reason_id: illness.id,
      absence_note: "שניים חולים",
    });
  });

  it("clears the reason and note when everyone came", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 4);
    const { data: reasons } = await admin
      .from("bc_absence_reasons")
      .select("id")
      .limit(1);
    await recordAttendance(client, booking.id, {
      attended: 1,
      absenceReasonId: reasons![0].id,
      absenceNote: "הערה",
    });

    const everyone = await recordAttendance(client, booking.id, {
      attended: 4,
      absenceReasonId: reasons![0].id,
      absenceNote: "נשאר?",
    });

    expect(everyone).toMatchObject({
      attended_count: 4,
      absence_reason_id: null,
      absence_note: "",
    });
  });

  it("clears a recorded attendance when given null", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 4);
    await recordAttendance(client, booking.id, { attended: 2 });

    const cleared = await recordAttendance(client, booking.id, {
      attended: null,
    });

    expect(cleared.attended_count).toBeNull();
  });

  it("accepts zero attendees", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 4);

    const none = await recordAttendance(client, booking.id, { attended: 0 });

    expect(none.attended_count).toBe(0);
  });

  it.each([5, -1])(
    "rejects %i attendees for a booking of 4",
    async (attended) => {
      const day = await createTourDay();
      const booking = await newBooking(day.date, 4);

      await expect(
        recordAttendance(client, booking.id, { attended }),
      ).rejects.toThrow("מספר המגיעים צריך להיות בין 0 ל־4.");
    },
  );

  it("rejects an over-long absence note", async () => {
    const day = await createTourDay();
    const booking = await newBooking(day.date, 4);

    await expect(
      recordAttendance(client, booking.id, {
        attended: 1,
        absenceNote: "א".repeat(201),
      }),
    ).rejects.toThrow();
  });
});
