import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addChange,
  addReservation,
  cancelByAuthority,
  confirmReservation,
  createBooking,
  decideChange,
  recordAuthorityPayment,
} from "@/lib/admin/black-canyon/operations";
import {
  fetchDebtReservations,
  fetchTourDay,
} from "@/lib/admin/black-canyon/queries";
import { approvedSeats } from "@/lib/admin/black-canyon/capacity";
import {
  FLAG,
  attentionItem,
  summarizeDay,
} from "@/lib/admin/black-canyon/attention";
import { authorityDebts } from "@/lib/admin/black-canyon/debts";
import { addDays, israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import { admin, adminSession, randomIsoDate } from "./helpers";

// INPA reservations, payments and changes (design §6; port of Django operations.py
// add_reservation / confirm / cancel_by_authority / record_authority_payment).

const RULES = { cancellation_days_before: 7, deadline_warning_days: 2 };

let client: SupabaseClient;
beforeAll(async () => {
  client = await adminSession();
});

async function dayOf(date: string) {
  return (await fetchTourDay(client, date))!;
}

describe("addReservation", () => {
  it("makes the first reservation on a day `original` and later ones `supplement`", async () => {
    const date = randomIsoDate(4000, 8000);

    const first = await addReservation(client, date, { seats: 20 });
    const second = await addReservation(client, date, { seats: 6 });

    expect(first.kind).toBe("original");
    expect(second.kind).toBe("supplement");
    expect((await dayOf(date)).reservations).toHaveLength(2);
  });

  it("adds a supplement's seats to the day total", async () => {
    const date = randomIsoDate(4000, 8000);

    await addReservation(client, date, { seats: 20 });
    await addReservation(client, date, { seats: 6 });

    const day = await dayOf(date);
    const approved = day.reservations.reduce(
      (total, row) => total + approvedSeats(row),
      0,
    );
    expect(approved).toBe(26);
  });

  it("confirms by default and approves the requested seats", async () => {
    const date = randomIsoDate(4000, 8000);

    const reservation = await addReservation(client, date, {
      seats: 12,
      reference: "A-1",
    });

    expect(reservation).toMatchObject({
      status: "confirmed",
      seats_requested: 12,
      seats_approved: 12,
      reference: "A-1",
    });
    const { data } = await admin
      .from("bc_authority_reservations")
      .select("requested_at, confirmed_at")
      .eq("id", reservation.id)
      .single();
    expect(data?.requested_at).not.toBeNull();
    expect(data?.confirmed_at).not.toBeNull();
  });

  it("approves nothing for a reservation that is only submitted", async () => {
    const date = randomIsoDate(4000, 8000);

    const reservation = await addReservation(client, date, {
      seats: 12,
      status: "submitted",
    });

    expect(reservation).toMatchObject({
      status: "submitted",
      seats_approved: null,
    });
    const { data } = await admin
      .from("bc_authority_reservations")
      .select("confirmed_at")
      .eq("id", reservation.id)
      .single();
    expect(data?.confirmed_at).toBeNull();
    expect(approvedSeats((await dayOf(date)).reservations[0])).toBe(0);
  });

  it("stores an explicit amount due", async () => {
    const date = randomIsoDate(4000, 8000);

    const reservation = await addReservation(client, date, {
      seats: 10,
      amountDue: 1234.5,
    });

    expect(reservation.amount_due).toBe(1234.5);
  });

  it.each([0, -3])("rejects %i seats", async (seats) => {
    const date = randomIsoDate(4000, 8000);

    await expect(addReservation(client, date, { seats })).rejects.toThrow(
      "לפחות 1",
    );
  });

  it("two concurrent adds on a new day produce exactly one original", async () => {
    const date = randomIsoDate(4000, 8000);

    await Promise.all([
      addReservation(client, date, { seats: 5 }),
      addReservation(client, date, { seats: 5 }),
    ]);

    const kinds = (await dayOf(date)).reservations
      .map((row) => row.kind)
      .sort();
    expect(kinds).toEqual(["original", "supplement"]);
  });
});

describe("confirmReservation", () => {
  it("records the approved seats and the confirmation time", async () => {
    const date = randomIsoDate(4000, 8000);
    const submitted = await addReservation(client, date, {
      seats: 20,
      status: "submitted",
    });

    const confirmed = await confirmReservation(client, submitted.id, 18);

    expect(confirmed).toMatchObject({
      status: "confirmed",
      seats_approved: 18,
    });
    expect(approvedSeats((await dayOf(date)).reservations[0])).toBe(18);
  });

  it("rejects a negative number of approved seats", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, { seats: 20 });

    await expect(
      confirmReservation(client, reservation.id, -1),
    ).rejects.toThrow("שלילי");
  });

  it("fails clearly for a reservation that does not exist", async () => {
    await expect(
      confirmReservation(client, "00000000-0000-0000-0000-000000000000", 5),
    ).rejects.toThrow("התיאום לא נמצא.");
  });
});

describe("cancelByAuthority", () => {
  it("zeroes the seats, raises the flag, and leaves customer bookings alone", async () => {
    // A random far-future date keeps the test repeatable on a shared DB; `today` is shifted to
    // sit 20 days before it, so the day is upcoming and outside the deadline window.
    const date = randomIsoDate(4000, 8000);
    const today = addDays(date, -20);
    const reservation = await addReservation(client, date, { seats: 24 });
    await createBooking(client, {
      day: date,
      contactName: "לקוח",
      phone: "+972500000101",
      participants: 5,
      seatStatus: "confirmed",
    });

    await cancelByAuthority(client, reservation.id);

    const summary = summarizeDay(await dayOf(date), today, RULES);
    expect(summary.approved).toBe(0);
    expect(summary.committed).toBe(5);
    expect(summary.balance).toBe(-5);
    expect(summary.flags).toContain(FLAG.CANCELLED_BY_AUTHORITY);
    expect(attentionItem(summary, today).title).toBe("הרשות ביטלה את התיאום");
  });

  it("is idempotent and keeps the first cancellation time", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, { seats: 10 });
    const first = await cancelByAuthority(client, reservation.id);

    const again = await cancelByAuthority(client, reservation.id);

    expect(again.status).toBe("cancelled_by_authority");
    const { data } = await admin
      .from("bc_authority_reservations")
      .select("cancelled_at")
      .eq("id", first.id)
      .single();
    expect(data?.cancelled_at).not.toBeNull();
    const { count } = await admin
      .from("bc_audit_log")
      .select("id", { count: "exact", head: true })
      .eq("row_id", first.id);
    expect(count).toBe(2); // insert + the one cancellation
  });
});

describe("recordAuthorityPayment", () => {
  it("computes open debt from payments and refunds", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, {
      seats: 20,
      amountDue: 2000,
    });
    const today = israelTodayIso();

    await recordAuthorityPayment(client, {
      reservationId: reservation.id,
      amount: 1500,
      paidOn: today,
    });
    await recordAuthorityPayment(client, {
      reservationId: reservation.id,
      amount: 500,
      paidOn: today,
    });
    await recordAuthorityPayment(client, {
      reservationId: reservation.id,
      amount: 300,
      paidOn: today,
      kind: "refund",
    });

    const mine = (await fetchDebtReservations(client)).filter(
      (row) => row.id === reservation.id,
    );
    const debts = authorityDebts(mine);
    expect(debts.totalPaid).toBe(1700);
    expect(debts.totalOpen).toBe(300);
    expect(debts.rows[0].state).toEqual({ text: "שולם חלקית", tone: "amber" });
  });

  it("lists a cancelled reservation with a payment for a refund check", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, { seats: 20 });
    await recordAuthorityPayment(client, {
      reservationId: reservation.id,
      amount: 400,
      paidOn: israelTodayIso(),
    });
    await cancelByAuthority(client, reservation.id);

    const mine = (await fetchDebtReservations(client)).filter(
      (row) => row.id === reservation.id,
    );

    const debts = authorityDebts(mine);
    expect(debts.rows).toEqual([]);
    expect(debts.checkRefund).toHaveLength(1);
  });

  it.each([0, -5])("rejects an amount of %i", async (amount) => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, { seats: 5 });

    await expect(
      recordAuthorityPayment(client, {
        reservationId: reservation.id,
        amount,
        paidOn: israelTodayIso(),
      }),
    ).rejects.toThrow("גדול מאפס");
  });

  it("rejects an over-long note", async () => {
    const date = randomIsoDate(4000, 8000);
    const reservation = await addReservation(client, date, { seats: 5 });

    await expect(
      recordAuthorityPayment(client, {
        reservationId: reservation.id,
        amount: 10,
        paidOn: israelTodayIso(),
        note: "א".repeat(201),
      }),
    ).rejects.toThrow("ארוכה מדי");
  });

  it("fails clearly for a reservation that does not exist", async () => {
    await expect(
      recordAuthorityPayment(client, {
        reservationId: "00000000-0000-0000-0000-000000000000",
        amount: 10,
        paidOn: israelTodayIso(),
      }),
    ).rejects.toThrow("התיאום לא נמצא.");
  });
});

describe("authority changes", () => {
  async function confirmedReservation(seats = 20) {
    return addReservation(client, randomIsoDate(4000, 8000), { seats });
  }

  it("a requested change does not affect the seat count", async () => {
    const reservation = await confirmedReservation();
    await addChange(client, {
      reservationId: reservation.id,
      kind: "cancel",
      seatsDelta: 0,
    });

    const day = await dayOf((await dayDate(reservation.tour_day_id))!);
    expect(approvedSeats(day.reservations[0])).toBe(20);
  });

  it("an approved reduction lowers the seats", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "reduce",
      seatsDelta: -4,
    });

    const decided = await decideChange(
      client,
      change.id,
      "approved",
      "אושר בטלפון",
    );

    expect(decided).toMatchObject({
      status: "approved",
      reference: "אושר בטלפון",
    });
    expect(decided.decided_at).not.toBeNull();
    const day = await dayOf((await dayDate(reservation.tour_day_id))!);
    expect(approvedSeats(day.reservations[0])).toBe(16);
  });

  it("a rejected change leaves the seats alone", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "reduce",
      seatsDelta: -10,
    });

    await decideChange(client, change.id, "rejected");

    const day = await dayOf((await dayDate(reservation.tour_day_id))!);
    expect(approvedSeats(day.reservations[0])).toBe(20);
  });

  it("an approved cancellation zeroes the reservation", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "cancel",
      seatsDelta: 7, // ignored for a cancellation
    });

    expect(change.seats_delta).toBe(0);
    await decideChange(client, change.id, "approved");

    const day = await dayOf((await dayDate(reservation.tour_day_id))!);
    expect(approvedSeats(day.reservations[0])).toBe(0);
  });

  it.each([
    ["reduce", 3],
    ["reduce", 0],
    ["increase", -3],
    ["increase", 0],
  ] as const)("rejects a %s with a delta of %i", async (kind, seatsDelta) => {
    const reservation = await confirmedReservation();

    await expect(
      addChange(client, { reservationId: reservation.id, kind, seatsDelta }),
    ).rejects.toThrow(/צריכה להיות מספר/);
  });

  it("re-sending the same decision is a harmless no-op", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "increase",
      seatsDelta: 2,
    });
    const first = await decideChange(client, change.id, "approved");

    const again = await decideChange(client, change.id, "approved");

    expect(again.decided_at).toBe(first.decided_at);
  });

  it("refuses to flip an already-decided change", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "increase",
      seatsDelta: 2,
    });
    await decideChange(client, change.id, "approved");

    await expect(decideChange(client, change.id, "rejected")).rejects.toThrow(
      "כבר נקבע",
    );
  });

  it("rejects a decision that is neither approval nor rejection", async () => {
    const reservation = await confirmedReservation();
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "increase",
      seatsDelta: 2,
    });

    const attempt = client.rpc("bc_decide_change", {
      p_change_id: change.id,
      p_status: "requested",
    });

    expect((await attempt).error?.message).toContain("אישור או דחייה");
  });
});

async function dayDate(tourDayId: string): Promise<string | undefined> {
  const { data } = await admin
    .from("bc_tour_days")
    .select("date")
    .eq("id", tourDayId)
    .single();
  return data?.date;
}

describe("status guards (review regression)", () => {
  it("refuses re-confirming a confirmed reservation, so approved seats cannot be overwritten", async () => {
    const reservation = await addReservation(client, randomIsoDate(7001, 7100), { seats: 20 });

    await expect(confirmReservation(client, reservation.id, 25)).rejects.toThrow(
      "התיאום כבר אושר",
    );
  });

  it("refuses confirming an authority-cancelled reservation", async () => {
    const reservation = await addReservation(client, randomIsoDate(7101, 7200), {
      seats: 10,
      status: "submitted",
    });
    await cancelByAuthority(client, reservation.id);

    await expect(confirmReservation(client, reservation.id, 10)).rejects.toThrow(
      "בוטל על ידי הרשות",
    );
  });

  it("refuses a change on a reservation that is not confirmed", async () => {
    const reservation = await addReservation(client, randomIsoDate(7201, 7300), {
      seats: 10,
      status: "submitted",
    });

    await expect(
      addChange(client, { reservationId: reservation.id, kind: "reduce", seatsDelta: -2 }),
    ).rejects.toThrow("רק לתיאום שאושר");
  });

  it("refuses deciding a requested change after the authority cancelled", async () => {
    const reservation = await addReservation(client, randomIsoDate(7301, 7400), { seats: 10 });
    const change = await addChange(client, {
      reservationId: reservation.id,
      kind: "increase",
      seatsDelta: 3,
    });
    await cancelByAuthority(client, reservation.id);

    await expect(decideChange(client, change.id, "approved")).rejects.toThrow(
      "התיאום אינו מאושר",
    );
  });
});
