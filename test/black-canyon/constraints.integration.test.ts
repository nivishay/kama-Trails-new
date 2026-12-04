import { describe, it, expect } from "vitest";
import {
  admin,
  createBooking,
  createReservation,
  createTourDay,
  POSTGRES_CHECK_VIOLATION,
  POSTGRES_UNIQUE_VIOLATION,
} from "./helpers";

// Invalid data is rejected by the database itself, not only by forms (design §9, port of Django's
// test_constraints.py). Writes go through the service-role client so RLS is out of the picture and
// only the table constraints are under test.

describe("bc_bookings constraints", () => {
  it("rejects zero participants", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);

    const { error } = await admin
      .from("bc_bookings")
      .update({ participants: 0 })
      .eq("id", booking.id);

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
    expect(error?.message).toContain("booking_participants_at_least_one");
  });

  it("rejects more attendees than participants", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, {
      participants: 2,
      original_participants: 2,
    });

    const { error } = await admin
      .from("bc_bookings")
      .update({ attended_count: 3 })
      .eq("id", booking.id);

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
    expect(error?.message).toContain(
      "booking_attended_not_more_than_participants",
    );
  });

  it("accepts attendance equal to participants and a null attendance", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, {
      participants: 2,
      original_participants: 2,
    });

    const { error } = await admin
      .from("bc_bookings")
      .update({ attended_count: 2 })
      .eq("id", booking.id);

    expect(error).toBeNull();
  });

  it("rejects a negative amount paid", async () => {
    const day = await createTourDay();
    const booking = await createBooking(day.tourId);

    const { error } = await admin
      .from("bc_bookings")
      .update({ amount_paid: -1 })
      .eq("id", booking.id);

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
  });

  it("rejects an unknown seat status", async () => {
    const day = await createTourDay();

    await expect(
      createBooking(day.tourId, { seat_status: "maybe" }),
    ).rejects.toThrow(/seat_status/);
  });

  it("rejects a duplicate external id for the same source", async () => {
    const day = await createTourDay();
    const externalId = `ext-${Date.now()}-${Math.random()}`;
    await createBooking(day.tourId, {
      external_source: "website",
      external_id: externalId,
    });

    const { error } = await admin.from("bc_bookings").insert({
      tour_id: day.tourId,
      contact_name: "כפילות",
      phone: "+972500000101",
      participants: 2,
      original_participants: 2,
      external_source: "website",
      external_id: externalId,
    });

    expect(error?.code).toBe(POSTGRES_UNIQUE_VIOLATION);
  });

  it("allows many manual bookings that have no external id", async () => {
    const day = await createTourDay();

    await createBooking(day.tourId);
    await expect(createBooking(day.tourId)).resolves.toBeDefined();
  });
});

describe("bc_authority_reservations constraints", () => {
  it("rejects a confirmed reservation without approved seats", async () => {
    const day = await createTourDay();

    const { error } = await admin
      .from("bc_authority_reservations")
      .insert({
        tour_day_id: day.id,
        status: "confirmed",
        seats_requested: 10,
      });

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
    expect(error?.message).toContain(
      "confirmed_reservation_has_seats_approved",
    );
  });

  it("accepts a confirmed reservation that has approved seats", async () => {
    const day = await createTourDay();

    await expect(
      createReservation(day.id, { status: "confirmed", seats_approved: 8 }),
    ).resolves.toBeDefined();
  });

  it("rejects negative requested seats", async () => {
    const day = await createTourDay();

    const { error } = await admin
      .from("bc_authority_reservations")
      .insert({ tour_day_id: day.id, seats_requested: -1 });

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
  });

  it("rejects a duplicate external id for the same source", async () => {
    const day = await createTourDay();
    const externalId = `ext-${Date.now()}-${Math.random()}`;
    await createReservation(day.id, {
      external_source: "email",
      external_id: externalId,
    });

    const { error } = await admin.from("bc_authority_reservations").insert({
      tour_day_id: day.id,
      seats_requested: 4,
      external_source: "email",
      external_id: externalId,
    });

    expect(error?.code).toBe(POSTGRES_UNIQUE_VIOLATION);
  });
});

describe("bc_authority_payments constraints", () => {
  it("rejects a zero amount (direction is `kind`, amount is always positive)", async () => {
    const day = await createTourDay();
    const reservation = await createReservation(day.id);

    const { error } = await admin
      .from("bc_authority_payments")
      .insert({
        reservation_id: reservation.id,
        amount: 0,
        paid_on: "2030-01-01",
      });

    expect(error?.code).toBe(POSTGRES_CHECK_VIOLATION);
  });
});

describe("bc_business_rules", () => {
  it("holds exactly one row and refuses a second", async () => {
    const { data, error } = await admin.from("bc_business_rules").select("id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: 1 }]);

    const { error: insertError } = await admin
      .from("bc_business_rules")
      .insert({ id: 2 });
    expect(insertError?.code).toBe(POSTGRES_CHECK_VIOLATION);
  });

  // Only fields no other test edits are asserted here: the audit/anonymize tests temporarily change
  // deadline_warning_days / booking_retention_months on the same shared row.
  it("is seeded with the unverified defaults and no prices", async () => {
    const { data } = await admin
      .from("bc_business_rules")
      .select("*")
      .eq("id", 1)
      .single();

    expect(data).toMatchObject({
      cancellation_days_before: 7,
      cancellation_cutoff_time: null,
      default_price_per_seat: null,
      customer_price_per_person: null,
    });
  });
});

describe("bc_absence_reasons seed", () => {
  it("ships the six default reasons in order", async () => {
    const { data } = await admin
      .from("bc_absence_reasons")
      .select("name")
      .order("sort_order")
      .limit(6);

    expect((data ?? []).map((reason) => reason.name)).toEqual([
      "מזג אוויר",
      "מחלה",
      "ביטול מאוחר",
      "לא הגיעו",
      "ללא הודעה",
      "אחר",
    ]);
  });
});
