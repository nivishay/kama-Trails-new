import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addReservation,
  createBooking,
} from "@/lib/admin/black-canyon/operations";
import { updateBusinessRules } from "@/lib/admin/black-canyon/settings";
import { fetchBusinessRules } from "@/lib/admin/black-canyon/queries";
import {
  POSTGRES_CHECK_VIOLATION,
  admin,
  adminSession,
  createTourDay,
  nonAdminSession,
  randomIsoDate,
} from "./helpers";

// Prices come from the single shared bc_business_rules row (design §4.1, §6). These are the only
// tests that assert on a price/amount that the rules would fill in, so they own that row: they set
// it, assert, and restore it. Other test files never assert on a defaulted price.

let client: SupabaseClient;
let originalRules: {
  default_price_per_seat: number | null;
  customer_price_per_person: number | null;
};

async function setPrices(prices: {
  default_price_per_seat: number | null;
  customer_price_per_person: number | null;
}) {
  const { error } = await admin
    .from("bc_business_rules")
    .update(prices)
    .eq("id", 1);
  if (error) throw new Error(`setPrices failed: ${error.message}`);
}

beforeAll(async () => {
  client = await adminSession();
  const { data } = await admin
    .from("bc_business_rules")
    .select("default_price_per_seat, customer_price_per_person")
    .eq("id", 1)
    .single();
  originalRules = data!;
});

afterAll(async () => {
  await setPrices(originalRules);
});

async function bookingOn(
  date: string,
  participants: number,
  priceTotal?: number | null,
) {
  return createBooking(client, {
    day: date,
    contactName: "לקוח",
    phone: "+972500000101",
    participants,
    priceTotal,
  });
}

describe("customer price default", () => {
  it("is prefilled from the price per person when no price is given", async () => {
    await setPrices({
      default_price_per_seat: null,
      customer_price_per_person: 250,
    });
    const day = await createTourDay();

    const booking = await bookingOn(day.date, 4);

    expect(booking.price_total).toBe(1000);
  });

  it("does not override an explicit price", async () => {
    await setPrices({
      default_price_per_seat: null,
      customer_price_per_person: 250,
    });
    const day = await createTourDay();

    const booking = await bookingOn(day.date, 4, 900);

    expect(booking.price_total).toBe(900);
  });

  it("leaves the price unset — not zero — when the rule is not set", async () => {
    await setPrices({
      default_price_per_seat: null,
      customer_price_per_person: null,
    });
    const day = await createTourDay();

    const booking = await bookingOn(day.date, 4);

    expect(booking.price_total).toBeNull();
  });

  it("keeps cents exact", async () => {
    await setPrices({
      default_price_per_seat: null,
      customer_price_per_person: 99.99,
    });
    const day = await createTourDay();

    const booking = await bookingOn(day.date, 3);

    expect(booking.price_total).toBe(299.97);
  });
});

describe("authority amount default", () => {
  it("is the price per seat times the seats when no amount is given", async () => {
    await setPrices({
      default_price_per_seat: 150,
      customer_price_per_person: null,
    });

    const reservation = await addReservation(
      client,
      randomIsoDate(4000, 8000),
      { seats: 20 },
    );

    expect(reservation.amount_due).toBe(3000);
  });

  it("does not override an explicit amount", async () => {
    await setPrices({
      default_price_per_seat: 150,
      customer_price_per_person: null,
    });

    const reservation = await addReservation(
      client,
      randomIsoDate(4000, 8000),
      {
        seats: 20,
        amountDue: 2500,
      },
    );

    expect(reservation.amount_due).toBe(2500);
  });

  it("leaves the amount unset — not zero — when the rule is not set", async () => {
    await setPrices({
      default_price_per_seat: null,
      customer_price_per_person: null,
    });

    const reservation = await addReservation(
      client,
      randomIsoDate(4000, 8000),
      { seats: 20 },
    );

    expect(reservation.amount_due).toBeNull();
  });
});

describe("updateBusinessRules (settings screen)", () => {
  // Changes only the two prices this file owns; every other value is written back as it was, so
  // files that assert on the shared row's other columns are never disturbed.
  async function currentAsInput() {
    const rules = await fetchBusinessRules(client);
    return {
      cancellationDaysBefore: rules.cancellation_days_before,
      cancellationCutoffTime:
        rules.cancellation_cutoff_time?.slice(0, 5) ?? null,
      deadlineWarningDays: rules.deadline_warning_days,
      defaultPricePerSeat: rules.default_price_per_seat,
      customerPricePerPerson: rules.customer_price_per_person,
      bookingRetentionMonths: rules.booking_retention_months,
    };
  }

  it("saves the prices and reads them back", async () => {
    const input = await currentAsInput();

    await updateBusinessRules(client, {
      ...input,
      defaultPricePerSeat: 111.5,
      customerPricePerPerson: 222,
    });

    const saved = await fetchBusinessRules(client);
    expect(saved.default_price_per_seat).toBe(111.5);
    expect(saved.customer_price_per_person).toBe(222);
    expect(saved.cancellation_days_before).toBe(input.cancellationDaysBefore);
  });

  it("lets the database refuse a value the form would have caught (last line of defence)", async () => {
    const input = await currentAsInput();

    await expect(
      updateBusinessRules(client, { ...input, defaultPricePerSeat: -5 }),
    ).rejects.toMatchObject({ code: POSTGRES_CHECK_VIOLATION });
    await expect(
      updateBusinessRules(client, { ...input, bookingRetentionMonths: 0 }),
    ).rejects.toMatchObject({ code: POSTGRES_CHECK_VIOLATION });
  });

  it("does nothing for a signed-in non-admin (RLS)", async () => {
    const input = await currentAsInput();
    const outsider = await nonAdminSession();

    await updateBusinessRules(outsider, {
      ...input,
      customerPricePerPerson: 999999,
    }).catch(() => undefined);

    const after = await fetchBusinessRules(client);
    expect(after.customer_price_per_person).toBe(input.customerPricePerPerson);
  });
});
