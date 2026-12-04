import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import {
  addReservation,
  confirmReservation,
  updateReservation,
} from "@/lib/admin/black-canyon/operations";
import {
  addAbsenceReason,
  renameAbsenceReason,
  setAbsenceReasonActive,
  setAbsenceReasonOrder,
} from "@/lib/admin/black-canyon/settings";
import { fetchAbsenceReasons } from "@/lib/admin/black-canyon/queries";
import { ANON_KEY, SUPABASE_URL } from "../reservation/env";
import {
  POSTGRES_CHECK_VIOLATION,
  POSTGRES_INSUFFICIENT_PRIVILEGE,
  POSTGRES_UNIQUE_VIOLATION,
  admin,
  adminSession,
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

describe("bc_update_reservation", () => {
  it("edits the reference and amount, and clears the amount with null", async () => {
    const date = randomIsoDate(6700, 6800);
    const reservation = await addReservation(client, date, {
      seats: 10,
      status: "submitted",
    });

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
    const date = randomIsoDate(6800, 6900);
    const reservation = await addReservation(client, date, {
      seats: 10,
      status: "submitted",
    });

    const edited = await updateReservation(client, reservation.id, {
      seatsRequested: 14,
    });

    expect(edited.seats_requested).toBe(14);
    expect(edited.seats_approved).toBeNull();
  });

  it("refuses to change the seats of a confirmed reservation (approved seats move via a change)", async () => {
    const date = randomIsoDate(6900, 7000);
    const reservation = await addReservation(client, date, { seats: 10 });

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
    const date = randomIsoDate(7000, 7100);
    const reservation = await addReservation(client, date, {
      seats: 6,
      status: "submitted",
    });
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
    const date = randomIsoDate(7100, 7200);
    const reservation = await addReservation(client, date, {
      seats: 5,
      status: "submitted",
    });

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
    const date = randomIsoDate(7200, 7300);
    const reservation = await addReservation(client, date, {
      seats: 5,
      status: "submitted",
    });

    await expect(
      updateReservation(outsider, reservation.id, { reference: "hack" }),
    ).rejects.toMatchObject({ code: POSTGRES_INSUFFICIENT_PRIVILEGE });

    const anonymous = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
    });
    await expect(
      updateReservation(anonymous, reservation.id, { reference: "hack" }),
    ).rejects.toBeDefined();

    const { data } = await admin
      .from("bc_authority_reservations")
      .select("reference")
      .eq("id", reservation.id)
      .single();
    expect(data?.reference).toBe("");
  });

  it("records the edit in the audit log", async () => {
    const date = randomIsoDate(7300, 7400);
    const reservation = await addReservation(client, date, {
      seats: 5,
      status: "submitted",
    });
    await updateReservation(client, reservation.id, { reference: "audited" });

    const { data } = await admin
      .from("bc_audit_log")
      .select("op, new_row")
      .eq("row_id", reservation.id)
      .order("id", { ascending: false })
      .limit(1);

    expect(data?.[0]).toMatchObject({
      op: "U",
      new_row: { reference: "audited" },
    });
  });
});

describe("absence reasons (settings)", () => {
  it("adds, renames, orders and hides a reason, and the list shows is_active", async () => {
    const name = uniqueReasonName();
    await addAbsenceReason(client, name, 900);

    const created = (await fetchAbsenceReasons(client)).find(
      (reason) => reason.name === name,
    );
    expect(created).toMatchObject({ sort_order: 900, is_active: true });

    const renamed = uniqueReasonName();
    await renameAbsenceReason(client, created!.id, renamed);
    await setAbsenceReasonOrder(client, created!.id, 901);
    await setAbsenceReasonActive(client, created!.id, false);

    const after = (await fetchAbsenceReasons(client)).find(
      (reason) => reason.id === created!.id,
    );
    expect(after).toMatchObject({
      name: renamed,
      sort_order: 901,
      is_active: false,
    });
  });

  it("keeps a hidden reason on the bookings that already used it", async () => {
    const name = uniqueReasonName();
    await addAbsenceReason(client, name, 910);
    const reason = (await fetchAbsenceReasons(client)).find(
      (row) => row.name === name,
    )!;
    const date = randomIsoDate(7400, 7500);
    const { data: day } = await admin
      .from("bc_tour_days")
      .insert({ date })
      .select()
      .single();
    const { data: tour } = await admin
      .from("bc_tours")
      .insert({ tour_day_id: day!.id })
      .select()
      .single();
    const { data: booking } = await admin
      .from("bc_bookings")
      .insert({
        tour_id: tour!.id,
        contact_name: "לקוח",
        phone: "+972500000101",
        participants: 2,
        original_participants: 2,
        absence_reason_id: reason.id,
      })
      .select()
      .single();

    await setAbsenceReasonActive(client, reason.id, false);

    const { data: stillThere } = await admin
      .from("bc_bookings")
      .select("absence_reason_id")
      .eq("id", booking!.id)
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
    const name = uniqueReasonName();
    await expect(addAbsenceReason(outsider, name, 930)).rejects.toBeDefined();

    await addAbsenceReason(client, name, 931);
    const reason = (await fetchAbsenceReasons(client)).find(
      (row) => row.name === name,
    )!;

    await renameAbsenceReason(outsider, reason.id, "hacked").catch(
      () => undefined,
    );
    const { data: unchanged } = await admin
      .from("bc_absence_reasons")
      .select("name")
      .eq("id", reason.id)
      .single();
    expect(unchanged?.name).toBe(name);

    await client.from("bc_absence_reasons").delete().eq("id", reason.id);
    const { data: stillThere } = await admin
      .from("bc_absence_reasons")
      .select("id")
      .eq("id", reason.id);
    expect(stillThere).toHaveLength(1);
  });

  it("writes an audit entry when a reason changes", async () => {
    const name = uniqueReasonName();
    await addAbsenceReason(client, name, 940);
    const reason = (await fetchAbsenceReasons(client)).find(
      (row) => row.name === name,
    )!;
    await setAbsenceReasonActive(client, reason.id, false);

    const { data } = await admin
      .from("bc_audit_log")
      .select("op, new_row")
      .eq("row_id", reason.id)
      .order("id", { ascending: false })
      .limit(1);

    expect(data?.[0]).toMatchObject({ op: "U", new_row: { is_active: false } });
  });
});
