import { describe, expect, it } from "vitest";
import { anon } from "../reservation/helpers";
import {
  admin,
  createBooking,
  createReservation,
  createTourDay,
  nonAdminSession,
} from "./helpers";

// Every Black Canyon write RPC must refuse anyone who is not a signed-in admin (design §5):
// the public (anon) role cannot even call it, and a signed-in non-admin is stopped by the gate.

const SOME_ID = "00000000-0000-0000-0000-000000000000";
const SOME_DATE = "5000-01-01";

const ADMIN_RPCS: Array<[string, Record<string, unknown>]> = [
  ["bc_get_or_create_tour_day", { p_date: SOME_DATE }],
  [
    "bc_create_booking",
    {
      p_options: {
        day: SOME_DATE,
        contact_name: "פורץ",
        phone: "+972500000101",
        participants: 1,
      },
    },
  ],
  ["bc_update_booking", { p_id: SOME_ID, p_fields: {} }],
  ["bc_partial_cancel", { p_id: SOME_ID, p_new_participants: 1 }],
  ["bc_full_cancel", { p_id: SOME_ID }],
  ["bc_record_attendance", { p_id: SOME_ID, p_attended: 1 }],
  ["bc_add_reservation", { p_day: SOME_DATE, p_opts: { seats: 5 } }],
  ["bc_confirm_reservation", { p_id: SOME_ID, p_seats_approved: 5 }],
  ["bc_cancel_by_authority", { p_id: SOME_ID }],
  [
    "bc_record_authority_payment",
    { p_reservation_id: SOME_ID, p_amount: 10, p_paid_on: SOME_DATE },
  ],
  [
    "bc_add_change",
    { p_reservation_id: SOME_ID, p_kind: "cancel", p_seats_delta: 0 },
  ],
  ["bc_decide_change", { p_change_id: SOME_ID, p_status: "approved" }],
  ["bc_anonymize_old_bookings", { p_dry_run: true }],
];

const INTERNAL_HELPERS: Array<[string, Record<string, unknown>]> = [
  ["bc_require_admin", {}],
  ["bc_lock_booking", { p_id: SOME_ID }],
  ["bc_lock_reservation", { p_id: SOME_ID }],
  ["bc_default_tour_id", { p_tour_day_id: SOME_ID }],
  ["bc_check_phone", { p_phone: "0500000101" }],
];

describe.each(ADMIN_RPCS)("%s", (name, args) => {
  it("is not callable by the public (anon) role", async () => {
    const { error } = await anon.rpc(name, args);

    expect(error).not.toBeNull();
  });

  it("is refused for a signed-in non-admin", async () => {
    const client = await nonAdminSession();

    const { error } = await client.rpc(name, args);

    expect(error?.message).toBe("admin only");
  });
});

describe.each(INTERNAL_HELPERS)("internal helper %s", (name, args) => {
  it("is not callable through the API by anyone", async () => {
    const client = await nonAdminSession();

    expect((await anon.rpc(name, args)).error).not.toBeNull();
    expect((await client.rpc(name, args)).error).not.toBeNull();
  });
});

describe("a refused write changes nothing", () => {
  it("leaves a booking untouched when a non-admin tries to cancel it", async () => {
    const client = await nonAdminSession();
    const day = await createTourDay();
    const booking = await createBooking(day.tourId, { seat_status: "held" });

    await client.rpc("bc_full_cancel", { p_id: booking.id });
    await client.rpc("bc_partial_cancel", {
      p_id: booking.id,
      p_new_participants: 1,
    });

    const { data } = await admin
      .from("bc_bookings")
      .select("seat_status, participants")
      .eq("id", booking.id);
    expect(data).toEqual([{ seat_status: "held", participants: 2 }]);
  });

  it("leaves a reservation untouched when a non-admin tries to cancel it", async () => {
    const client = await nonAdminSession();
    const day = await createTourDay();
    const reservation = await createReservation(day.id, {
      status: "confirmed",
      seats_approved: 8,
    });

    await client.rpc("bc_cancel_by_authority", { p_id: reservation.id });

    const { data } = await admin
      .from("bc_authority_reservations")
      .select("status")
      .eq("id", reservation.id);
    expect(data).toEqual([{ status: "confirmed" }]);
  });
});
