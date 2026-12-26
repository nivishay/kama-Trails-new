import { afterAll, describe, expect, it } from "vitest";
import { admin, adminSession, createBooking, createTourDay } from "./helpers";

// bc_anonymize_old_bookings (design §4.4): a privacy tool that must (a) do nothing while retention
// is unset, (b) only count on a dry run, (c) replace contact details AND scrub the audit log, and
// (d) be safe to re-run. It reads the single global bc_business_rules row, so these tests restore
// it afterwards. Test data lives in the 1900s (always older than any cutoff); every other
// bc_* test uses far-future dates, so it is never touched.

const PLACEHOLDER_NAME = "לקוח (נמחק)";
const PLACEHOLDER_PHONE = "000";
const RETENTION_MONTHS = 12;
const OLD_YEAR_FROM = 1900;
const OLD_YEAR_TO = 1990;

async function setRetention(months: number | null) {
  const { error } = await admin
    .from("bc_business_rules")
    .update({ booking_retention_months: months })
    .eq("id", 1);
  if (error) throw new Error(`setRetention failed: ${error.message}`);
}

async function oldBooking(fields: Record<string, unknown> = {}) {
  const day = await createTourDay(OLD_YEAR_FROM, OLD_YEAR_TO);
  return createBooking(day.tourId, fields);
}

async function readBooking(id: string) {
  const { data } = await admin
    .from("bc_bookings")
    .select("*")
    .eq("id", id)
    .single();
  return data!;
}

afterAll(async () => {
  await setRetention(null);
});

describe("bc_anonymize_old_bookings", () => {
  it("does nothing while no retention period is set", async () => {
    await setRetention(null);
    const booking = await oldBooking({ contact_name: "דנה לוי-ללא-שינוי" });
    const client = await adminSession();

    const { data, error } = await client.rpc("bc_anonymize_old_bookings");

    expect(error).toBeNull();
    expect(data).toBe(0);
    expect((await readBooking(booking.id)).contact_name).toBe(
      "דנה לוי-ללא-שינוי",
    );
  });

  it("only counts on a dry run and changes nothing", async () => {
    await setRetention(RETENTION_MONTHS);
    const booking = await oldBooking({ contact_name: "דנה לוי-ספירה" });
    const client = await adminSession();

    const { data, error } = await client.rpc("bc_anonymize_old_bookings", {
      p_dry_run: true,
    });

    expect(error).toBeNull();
    expect(data).toBeGreaterThanOrEqual(1);
    expect((await readBooking(booking.id)).contact_name).toBe("דנה לוי-ספירה");
  });

  it("replaces contact details of old bookings and keeps the rest", async () => {
    await setRetention(RETENTION_MONTHS);
    const booking = await oldBooking({
      contact_name: "דנה לוי-למחיקה",
      phone: "+972500000777",
      notes: "אלרגיה לבוטנים",
      participants: 3,
      original_participants: 3,
    });
    const client = await adminSession();

    const { data, error } = await client.rpc("bc_anonymize_old_bookings");

    expect(error).toBeNull();
    expect(data).toBeGreaterThanOrEqual(1);
    expect(await readBooking(booking.id)).toMatchObject({
      contact_name: PLACEHOLDER_NAME,
      phone: PLACEHOLDER_PHONE,
      notes: "",
      absence_note: "",
      participants: 3,
    });
  });

  it("scrubs the old values out of the audit log too", async () => {
    await setRetention(RETENTION_MONTHS);
    const booking = await oldBooking({
      contact_name: "דנה לוי-היסטוריה",
      phone: "+972500000888",
      notes: "הערה רגישה",
    });
    await admin
      .from("bc_bookings")
      .update({ notes: "הערה רגישה שנייה" })
      .eq("id", booking.id);
    const client = await adminSession();

    await client.rpc("bc_anonymize_old_bookings");

    const { data: rows } = await admin
      .from("bc_audit_log")
      .select("*")
      .eq("row_id", booking.id);
    expect((rows ?? []).length).toBeGreaterThanOrEqual(3);
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain("דנה לוי-היסטוריה");
    expect(everything).not.toContain("+972500000888");
    expect(everything).not.toContain("הערה רגישה");
  });

  it("leaves bookings inside the retention window alone", async () => {
    await setRetention(RETENTION_MONTHS);
    const futureDay = await createTourDay();
    const booking = await createBooking(futureDay.tourId, {
      contact_name: "דנה לוי-עתידי",
    });
    const client = await adminSession();

    await client.rpc("bc_anonymize_old_bookings");

    expect((await readBooking(booking.id)).contact_name).toBe("דנה לוי-עתידי");
  });

  it("is safe to run twice (already-anonymized rows are skipped)", async () => {
    await setRetention(RETENTION_MONTHS);
    await oldBooking({ contact_name: "דנה לוי-פעמיים" });
    const client = await adminSession();
    await client.rpc("bc_anonymize_old_bookings");

    const { data, error } = await client.rpc("bc_anonymize_old_bookings");

    expect(error).toBeNull();
    expect(data).toBe(0);
  });
});
