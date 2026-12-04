import { describe, it, expect } from "vitest";
import { admin, adminSession, createBooking, createTourDay } from "./helpers";

// bc_audit_log is written by a trigger on every bc_* data table (design §4.2) and powers the day
// page's "עדכונים אחרונים". The actor is the signed-in admin (auth.uid()/email snapshot).

async function auditRowsFor(rowId: string) {
  const { data, error } = await admin
    .from("bc_audit_log")
    .select("*")
    .eq("row_id", rowId)
    .order("id");
  if (error) throw new Error(`read audit log failed: ${error.message}`);
  return data ?? [];
}

async function adminUserId(): Promise<string> {
  const client = await adminSession();
  const { data } = await client.auth.getUser();
  return data.user!.id;
}

describe("bc_audit_log", () => {
  it("records an insert with the acting admin", async () => {
    const client = await adminSession();
    const day = await createTourDay();

    const { data: booking } = await client
      .from("bc_bookings")
      .insert({
        tour_id: day.tourId,
        contact_name: "דנה כהן",
        phone: "+972500000101",
        participants: 2,
        original_participants: 2,
      })
      .select("id")
      .single();

    const rows = await auditRowsFor(booking!.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      table_name: "bc_bookings",
      op: "I",
      old_row: null,
    });
    expect(rows[0].new_row).toMatchObject({
      contact_name: "דנה כהן",
      participants: 2,
    });
    expect(rows[0].changed_by).toBe(await adminUserId());
    expect(rows[0].changed_by_label).toContain("@");
  });

  it("records an update with the old and new row", async () => {
    const client = await adminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, { notes: "לפני" });

    await client
      .from("bc_bookings")
      .update({ notes: "אחרי" })
      .eq("id", booking.id);

    const rows = await auditRowsFor(booking.id);
    const update = rows.find((row) => row.op === "U");
    expect(update?.old_row).toMatchObject({ notes: "לפני" });
    expect(update?.new_row).toMatchObject({ notes: "אחרי" });
  });

  it("writes nothing for an update that changed nothing", async () => {
    const client = await adminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, { notes: "זהה" });
    const before = (await auditRowsFor(booking.id)).length;

    await client
      .from("bc_bookings")
      .update({ notes: "זהה" })
      .eq("id", booking.id);

    expect(await auditRowsFor(booking.id)).toHaveLength(before);
  });

  it("leaves the actor empty for a system (service-role) write", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);

    const [insert] = await auditRowsFor(booking.id);

    expect(insert.changed_by).toBeNull();
    expect(insert.changed_by_label).toBe("");
  });

  it("audits the single business-rules row without a uuid key", async () => {
    const client = await adminSession();
    const { data: before } = await client
      .from("bc_business_rules")
      .select("deadline_warning_days")
      .eq("id", 1)
      .single();
    const next = before!.deadline_warning_days === 2 ? 3 : 2;

    await client
      .from("bc_business_rules")
      .update({ deadline_warning_days: next })
      .eq("id", 1);
    await client
      .from("bc_business_rules")
      .update({ deadline_warning_days: before!.deadline_warning_days })
      .eq("id", 1);

    const { data } = await admin
      .from("bc_audit_log")
      .select("row_id, op")
      .eq("table_name", "bc_business_rules")
      .order("id", { ascending: false })
      .limit(1);
    expect(data).toEqual([{ row_id: null, op: "U" }]);
  });

  it("keeps updated_at moving forward on update", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);
    const { data: before } = await admin
      .from("bc_bookings")
      .select("updated_at")
      .eq("id", booking.id)
      .single();

    await admin
      .from("bc_bookings")
      .update({ notes: "שינוי" })
      .eq("id", booking.id);

    const { data: after } = await admin
      .from("bc_bookings")
      .select("updated_at")
      .eq("id", booking.id)
      .single();
    expect(new Date(after!.updated_at).getTime()).toBeGreaterThan(
      new Date(before!.updated_at).getTime(),
    );
  });
});
