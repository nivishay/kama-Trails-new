import { describe, it, expect } from "vitest";
import { anon } from "../reservation/helpers";
import {
  admin,
  adminSession,
  createBooking,
  createReservation,
  createTourDay,
  nonAdminSession,
  POSTGRES_INSUFFICIENT_PRIVILEGE,
} from "./helpers";

// RLS + grants for every bc_* table (design §5, §4.3): admins read and write, everyone else gets
// nothing, and NOBODY can delete. The behaviour is exercised through real signed-in sessions so
// is_admin() is genuinely evaluated (not bypassed by service_role).

const DATA_TABLES = [
  "bc_tour_days",
  "bc_tours",
  "bc_authority_reservations",
  "bc_authority_changes",
  "bc_authority_payments",
  "bc_absence_reasons",
  "bc_bookings",
  "bc_business_rules",
] as const;

describe("bc_* access for admins", () => {
  it("lets an admin read, insert and update", async () => {
    const client = await adminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);

    const { data: read, error: readError } = await client
      .from("bc_bookings")
      .select("id")
      .eq("id", booking.id);
    expect(readError).toBeNull();
    expect(read).toHaveLength(1);

    const { error: insertError } = await client
      .from("bc_authority_reservations")
      .insert({ tour_day_id: day.id, seats_requested: 5 });
    expect(insertError).toBeNull();

    const { data: updated, error: updateError } = await client
      .from("bc_bookings")
      .update({ notes: "עודכן" })
      .eq("id", booking.id)
      .select("notes");
    expect(updateError).toBeNull();
    expect(updated).toEqual([{ notes: "עודכן" }]);
  });
});

describe("bc_* access for a signed-in non-admin", () => {
  it.each(DATA_TABLES)("sees no rows in %s", async (table) => {
    const client = await nonAdminSession();
    const day = await createTourDay();
    await createBooking(day.tourId);

    const { data, error } = await client.from(table).select("*");

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("cannot insert a booking", async () => {
    const client = await nonAdminSession();
    const day = await createTourDay();

    const { error } = await client.from("bc_bookings").insert({
      tour_id: day.tourId,
      contact_name: "פורץ",
      phone: "+972500000101",
      participants: 1,
      original_participants: 1,
    });

    expect(error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });

  it("cannot change an existing booking", async () => {
    const client = await nonAdminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, { notes: "מקורי" });

    await client
      .from("bc_bookings")
      .update({ notes: "נפרץ" })
      .eq("id", booking.id);

    const { data } = await admin
      .from("bc_bookings")
      .select("notes")
      .eq("id", booking.id)
      .single();
    expect(data?.notes).toBe("מקורי");
  });

  it("cannot read the audit log", async () => {
    const client = await nonAdminSession();
    const day = await createTourDay();
    await createBooking(day.tourId);

    const { data, error } = await client.from("bc_audit_log").select("*");

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("cannot run the anonymization function", async () => {
    const client = await nonAdminSession();

    const { error } = await client.rpc("bc_anonymize_old_bookings", {
      p_dry_run: true,
    });

    expect(error?.message).toContain("admin only");
  });
});

describe("bc_* access for the public (anon) role", () => {
  it.each(DATA_TABLES)("is refused on %s", async (table) => {
    const { error } = await anon.from(table).select("*");

    expect(error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });

  it("cannot run the anonymization function", async () => {
    const { error } = await anon.rpc("bc_anonymize_old_bookings", {
      p_dry_run: true,
    });

    expect(error).not.toBeNull();
  });
});

describe("no deletes (design §4.3)", () => {
  it("refuses an admin deleting a booking", async () => {
    const client = await adminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);

    const { error } = await client
      .from("bc_bookings")
      .delete()
      .eq("id", booking.id);

    expect(error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
    const { data } = await admin
      .from("bc_bookings")
      .select("id")
      .eq("id", booking.id);
    expect(data).toHaveLength(1);
  });

  it.each(DATA_TABLES)("refuses an admin deleting from %s", async (table) => {
    const client = await adminSession();

    const { error } = await client.from(table).delete().not("id", "is", null);

    expect(error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });

  it("keeps reservations referenced by payments (restrict, not cascade)", async () => {
    const day = await createTourDay();
    const reservation = await createReservation(day.id);
    await admin
      .from("bc_authority_payments")
      .insert({
        reservation_id: reservation.id,
        amount: 100,
        paid_on: "2030-01-01",
      });

    const { error } = await admin
      .from("bc_authority_reservations")
      .delete()
      .eq("id", reservation.id);

    expect(error).not.toBeNull();
  });
});

describe("audit log is append-only", () => {
  it("refuses an admin writing, changing or deleting audit rows", async () => {
    const client = await adminSession();

    const inserted = await client
      .from("bc_audit_log")
      .insert({ table_name: "forged", op: "I", new_row: {} });
    const updated = await client
      .from("bc_audit_log")
      .update({ table_name: "forged" })
      .gt("id", 0);
    const deleted = await client.from("bc_audit_log").delete().gt("id", 0);

    expect(inserted.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
    expect(updated.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
    expect(deleted.error?.code).toBe(POSTGRES_INSUFFICIENT_PRIVILEGE);
  });
});
