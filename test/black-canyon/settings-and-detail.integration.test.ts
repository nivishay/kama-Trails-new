import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addReservation,
  confirmReservation,
  updateReservation,
} from "@/lib/admin/black-canyon/operations";
import {
  addAbsenceReason,
  updateAbsenceReason,
} from "@/lib/admin/black-canyon/settings";
import { fetchAbsenceReasons } from "@/lib/admin/black-canyon/queries";
import {
  POSTGRES_CHECK_VIOLATION,
  POSTGRES_INSUFFICIENT_PRIVILEGE,
  POSTGRES_UNIQUE_VIOLATION,
  admin,
  adminSession,
  anon,
  auditRowsFor,
  createBooking,
  createTourDay,
  nonAdminSession,
  randomIsoDate,
} from "./helpers";

// Phase 6–7 writes: bc_update_reservation (RPC) and the settings tables (direct writes under RLS).
// None of these touch the shared business-rules values other files assert on.

let client: SupabaseClient;
let outsider: SupabaseClient;
beforeAll(async () => {
  client = await adminSession();
  outsider = await nonAdminSession();
});

function uniqueReasonName(): string {
  return `סיבה-${crypto.randomUUID().slice(0, 12)}`;
}

function submittedReservation(seats: number) {
  return addReservation(client, randomIsoDate(), {
    seats,
    status: "submitted",
  });
}

async function newReason(sortOrder: number) {
  const name = uniqueReasonName();
  await addAbsenceReason(client, name, sortOrder);
  const reasons = await fetchAbsenceReasons(client);
  return reasons.find((reason) => reason.name === name)!;
}

describe("bc_update_reservation", () => {
  it("edits the reference and amount, and clears the amount with null", async () => {
    const reservation = await submittedReservation(10);

    const edited = await updateReservation(client, reservation.id, {
      reference: "  NK-77  ",
      amountDue: 1200,
    });
    expect(edited).toMatchObject({
      reference: "NK-77",
      amount_due: 1200,
      seats_requested: 10,
    });

    const cleared = await updateReservation(client, reservation.id, {
      amountDue: null,
    });
    expect(cleared.amount_due).toBeNull();
    expect(cleared.reference).toBe("NK-77");
  });

  it("changes the requested seats while the authority has not decided", async () => {
    const reservation = await submittedReservation(10);

    const edited = await updateReservation(client, reservation.id, {
      seatsRequested: 14,
    });

    expect(edited.seats_requested).toBe(14);
    expect(edited.seats_approved).toBeNull();
  });

  it("refuses to change the seats of a confirmed reservation (approved seats move via a change)", async () => {
    const reservation = await addReservation(client, randomIsoDate(), {
      seats: 10,
    });

    await expect(
      updateReservation(client, reservation.id, { seatsRequested: 3 }),
    ).rejects.toMatchObject({ code: POSTGRES_CHECK_VIOLATION });

    const sameSeats = await updateReservation(client, reservation.id, {
      seatsRequested: 10,
      reference: "ok",
    });
    expect(sameSeats.seats_approved).toBe(10);
  });

  it("still allows editing the reference of a reservation after it is confirmed", async () => {
    const reservation = await submittedReservation(6);
    await confirmReservation(client, reservation.id, 6);

    const edited = await updateReservation(client, reservation.id, {
      reference: "after",
    });

    expect(edited).toMatchObject({ reference: "after", seats_approved: 6 });
  });

  it.each([
    [{ seatsRequested: 0 }],
    [{ seatsRequested: -2 }],
    [{ amountDue: -1 }],
    [{ reference: "x".repeat(61) }],
  ])("rejects invalid input %j", async (changes) => {
    const reservation = await submittedReservation(5);

    await expect(
      updateReservation(client, reservation.id, changes),
    ).rejects.toMatchObject({
      code: POSTGRES_CHECK_VIOLATION,
    });
  });

  it("reports an unknown reservation without leaking anything", async () => {
    await expect(
      updateReservation(client, "00000000-0000-0000-0000-000000000000", {
        reference: "x",
      }),
    ).rejects.toMatchObject({ code: "P0002" });
  });

  it("is refused for a signed-in non-admin and for an anonymous caller", async () => {
    const reservation = await submittedReservation(5);

    await expect(
      updateReservation(outsider, reservation.id, { reference: "hack" }),
    ).rejects.toMatchObject({ code: POSTGRES_INSUFFICIENT_PRIVILEGE });

    await expect(
      updateReservation(anon, reservation.id, { reference: "hack" }),
    ).rejects.toBeDefined();

    const { data } = await admin
      .from("bc_authority_reservations")
      .select("reference")
      .eq("id", reservation.id)
      .single();
    expect(data?.reference).toBe("");
  });

  it("records the edit in the audit log", async () => {
    const reservation = await submittedReservation(5);
    await updateReservation(client, reservation.id, { reference: "audited" });

    expect((await auditRowsFor(reservation.id)).at(-1)).toMatchObject({
      op: "U",
      new_row: { reference: "audited" },
    });
  });
});

describe("absence reasons (settings)", () => {
  it("adds, renames, orders and hides a reason, and the list shows is_active", async () => {
    const created = await newReason(900);
    expect(created).toMatchObject({ sort_order: 900, is_active: true });

    const renamed = uniqueReasonName();
    await updateAbsenceReason(client, created.id, { name: renamed });
    await updateAbsenceReason(client, created.id, { sort_order: 901 });
    await updateAbsenceReason(client, created.id, { is_active: false });

    const after = (await fetchAbsenceReasons(client)).find(
      (reason) => reason.id === created.id,
    );
    expect(after).toMatchObject({
      name: renamed,
      sort_order: 901,
      is_active: false,
    });
  });

  it("keeps a hidden reason on the bookings that already used it", async () => {
    const reason = await newReason(910);
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, {
      absence_reason_id: reason.id,
    });

    await updateAbsenceReason(client, reason.id, { is_active: false });

    const { data: stillThere } = await admin
      .from("bc_bookings")
      .select("absence_reason_id")
      .eq("id", booking.id)
      .single();
    expect(stillThere?.absence_reason_id).toBe(reason.id);
  });

  it("rejects a duplicate name, an empty name and an over-long name", async () => {
    const name = uniqueReasonName();
    await addAbsenceReason(client, name, 920);

    await expect(addAbsenceReason(client, name, 921)).rejects.toMatchObject({
      code: POSTGRES_UNIQUE_VIOLATION,
    });
    await expect(addAbsenceReason(client, "   ", 922)).rejects.toMatchObject({
      code: POSTGRES_CHECK_VIOLATION,
    });
    await expect(
      addAbsenceReason(client, "x".repeat(61), 923),
    ).rejects.toMatchObject({
      code: POSTGRES_CHECK_VIOLATION,
    });
  });

  it("cannot be written by a non-admin (RLS), and nothing can delete a reason", async () => {
    await expect(
      addAbsenceReason(outsider, uniqueReasonName(), 930),
    ).rejects.toBeDefined();
    const reason = await newReason(931);

    await updateAbsenceReason(outsider, reason.id, { name: "hacked" }).catch(
      () => undefined,
    );
    const { data: unchanged } = await admin
      .from("bc_absence_reasons")
      .select("name")
      .eq("id", reason.id)
      .single();
    expect(unchanged?.name).toBe(reason.name);

    await client.from("bc_absence_reasons").delete().eq("id", reason.id);
    const { data: stillThere } = await admin
      .from("bc_absence_reasons")
      .select("id")
      .eq("id", reason.id);
    expect(stillThere).toHaveLength(1);
  });

  it("writes an audit entry when a reason changes", async () => {
    const reason = await newReason(940);
    await updateAbsenceReason(client, reason.id, { is_active: false });

    expect((await auditRowsFor(reason.id)).at(-1)).toMatchObject({
      op: "U",
      new_row: { is_active: false },
    });
  });
});
