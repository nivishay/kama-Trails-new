import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addReservation,
  createBooking,
  fullCancel,
} from "@/lib/admin/black-canyon/operations";
import {
  fetchBooking,
  fetchBookings,
  fetchReservation,
} from "@/lib/admin/black-canyon/queries";
import { adminSession, randomIsoDate } from "./helpers";

// The bookings list, single booking and single reservation reads used by the write screens.

let client: SupabaseClient;
beforeAll(async () => {
  client = await adminSession();
});

// A letters-only name that no other test uses. No digits: 3+ digits would also trigger the phone
// search and match unrelated bookings, making the result count nondeterministic.
const NAME_LETTERS = "אבגדהוזחטיכלמנסעפצקרשת";
const UNIQUE_NAME_LENGTH = 10;

function uniqueName(): string {
  return Array.from(
    { length: UNIQUE_NAME_LENGTH },
    () => NAME_LETTERS[Math.floor(Math.random() * NAME_LETTERS.length)],
  ).join("");
}

describe("fetchBookings", () => {
  it("finds a booking by name and carries its tour date", async () => {
    const date = randomIsoDate(4000, 5000);
    const name = uniqueName();
    await createBooking(client, {
      day: date,
      contactName: name,
      phone: "+972501112233",
      participants: 3,
    });

    const found = await fetchBookings(client, { search: name });

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ tour_date: date, participants: 3 });
  });

  it("finds a booking by a local-format phone fragment", async () => {
    const date = randomIsoDate(5001, 5500);
    const digits = String(Math.floor(1000000 + Math.random() * 8999999));
    await createBooking(client, {
      day: date,
      contactName: uniqueName(),
      phone: `+97250${digits}`,
      participants: 2,
    });

    const found = await fetchBookings(client, { search: `050-${digits}` });

    expect(found.map((booking) => booking.phone)).toContain(`+97250${digits}`);
  });

  it("does not treat PostgREST syntax in the search text as filter syntax", async () => {
    await expect(
      fetchBookings(client, { search: "a,phone.eq.1),(b" }),
    ).resolves.toBeDefined();
  });

  it("filters by seat status and by from-date", async () => {
    const date = randomIsoDate(5501, 6000);
    const name = uniqueName();
    const booking = await createBooking(client, {
      day: date,
      contactName: name,
      phone: "+972501112244",
      participants: 2,
      seatStatus: "confirmed",
    });
    await fullCancel(client, booking.id);

    const cancelled = await fetchBookings(client, {
      search: name,
      seatStatus: "cancelled",
    });
    const confirmed = await fetchBookings(client, {
      search: name,
      seatStatus: "confirmed",
    });
    const afterIt = await fetchBookings(client, {
      search: name,
      fromDate: "2099-01-01",
    });

    expect(cancelled).toHaveLength(1);
    expect(confirmed).toHaveLength(0);
    expect(afterIt.length).toBeLessThanOrEqual(cancelled.length);
    expect(afterIt.every((row) => row.tour_date >= "2099-01-01")).toBe(true);
  });

  it("orders by tour date", async () => {
    const dates = [randomIsoDate(6001, 6100), randomIsoDate(6200, 6300)];
    const name = uniqueName();
    for (const day of [...dates].reverse()) {
      await createBooking(client, {
        day,
        contactName: name,
        phone: "+972501112255",
        participants: 1,
      });
    }

    const found = await fetchBookings(client, { search: name });

    expect(found.map((row) => row.tour_date)).toEqual([...dates].sort());
  });
});

describe("fetchBookings paging", () => {
  // Regression: one request is capped by PostgREST max_rows, silently dropping bookings.
  it("returns every matching booking across several pages", async () => {
    const name = uniqueName();
    const day = randomIsoDate(6600, 6700);
    for (let index = 0; index < 3; index += 1) {
      await createBooking(client, {
        day,
        contactName: name,
        phone: "+972501112277",
        participants: 1,
      });
    }

    const found = await fetchBookings(client, { search: name }, 2);

    expect(found).toHaveLength(3);
    expect(new Set(found.map((row) => row.id)).size).toBe(3);
  });
});

describe("fetchBooking", () => {
  it("returns the booking with its date, or null for an unknown id", async () => {
    const date = randomIsoDate(6400, 6500);
    const created = await createBooking(client, {
      day: date,
      contactName: uniqueName(),
      phone: "+972501112266",
      participants: 2,
    });

    expect(await fetchBooking(client, created.id)).toMatchObject({
      id: created.id,
      tour_date: date,
    });
    expect(
      await fetchBooking(client, "00000000-0000-0000-0000-000000000000"),
    ).toBeNull();
  });
});

describe("fetchReservation", () => {
  it("returns the reservation with its tour date and children", async () => {
    const date = randomIsoDate(6600, 6700);
    const reservation = await addReservation(client, date, { seats: 12 });

    const found = await fetchReservation(client, reservation.id);

    expect(found).toMatchObject({
      id: reservation.id,
      tour_date: date,
      changes: [],
      payments: [],
    });
    expect(
      await fetchReservation(client, "00000000-0000-0000-0000-000000000000"),
    ).toBeNull();
  });
});
