import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomInt, randomUUID } from "node:crypto";
import { admin, adminSession } from "../reservation/helpers";
import { ANON_KEY, SUPABASE_URL } from "../reservation/env";

// Shared arrange/inspect helpers for the Black Canyon (bc_*) integration tests. Arranging uses the
// service-role client (bypasses RLS); the behaviour under test always goes through a signed-in
// admin / non-admin session, exactly like the app.

export { admin, adminSession };

export const POSTGRES_UNIQUE_VIOLATION = "23505";
export const POSTGRES_CHECK_VIOLATION = "23514";
// PostgREST reports both "permission denied" and "row-level security violation" as 42501.
export const POSTGRES_INSUFFICIENT_PRIVILEGE = "42501";

const MAX_DATE_ATTEMPTS = 10;
const MAX_DAY_OF_MONTH = 28;

export interface TourDay {
  id: string;
  date: string;
}

export interface Booking {
  id: string;
  tour_id: string;
}

/** A random calendar date within [yearFrom, yearTo]; far-future years keep rows out of retention. */
export function randomIsoDate(yearFrom: number, yearTo: number): string {
  const year = randomInt(yearFrom, yearTo + 1);
  const month = randomInt(1, 13);
  const day = randomInt(1, MAX_DAY_OF_MONTH + 1);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Create a tour day (+ its default tour) on a random date inside [yearFrom, yearTo].
 * `bc_tour_days.date` is unique and the local DB is shared by every test, so a random date plus a
 * retry on collision keeps tests isolated. Far-future years keep rows out of the retention window.
 */
export async function createTourDay(
  yearFrom = 4000,
  yearTo = 8000,
): Promise<TourDay & { tourId: string }> {
  for (let attempt = 0; attempt < MAX_DATE_ATTEMPTS; attempt += 1) {
    const date = randomIsoDate(yearFrom, yearTo);
    const { data: day, error } = await admin
      .from("bc_tour_days")
      .insert({ date })
      .select()
      .single();
    if (error?.code === POSTGRES_UNIQUE_VIOLATION) continue;
    if (error) throw new Error(`createTourDay failed: ${error.message}`);

    const { data: tour, error: tourError } = await admin
      .from("bc_tours")
      .insert({ tour_day_id: day.id })
      .select()
      .single();
    if (tourError) throw new Error(`createTour failed: ${tourError.message}`);
    return { id: day.id as string, date, tourId: tour.id as string };
  }
  throw new Error("createTourDay: could not find a free date");
}

export async function createReservation(
  tourDayId: string,
  fields: Record<string, unknown> = {},
): Promise<{ id: string }> {
  const { data, error } = await admin
    .from("bc_authority_reservations")
    .insert({ tour_day_id: tourDayId, seats_requested: 10, ...fields })
    .select()
    .single();
  if (error) throw new Error(`createReservation failed: ${error.message}`);
  return data as { id: string };
}

export async function createBooking(
  tourId: string,
  fields: Record<string, unknown> = {},
): Promise<Booking> {
  const { data, error } = await admin
    .from("bc_bookings")
    .insert({
      tour_id: tourId,
      contact_name: `לקוח בדיקה ${randomUUID().slice(0, 8)}`,
      phone: "+972500000101",
      participants: 2,
      original_participants: 2,
      ...fields,
    })
    .select()
    .single();
  if (error) throw new Error(`createBooking failed: ${error.message}`);
  return data as Booking;
}

// A signed-in user with NO admin role — the "someone who is logged in but must not get in" case.
let nonAdminSessionPromise: Promise<SupabaseClient> | undefined;

export function nonAdminSession(): Promise<SupabaseClient> {
  nonAdminSessionPromise ??= (async () => {
    const email = `customer-${randomUUID().slice(0, 8)}@example.com`;
    const password = randomUUID();
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createError)
      throw new Error(`create user failed: ${createError.message}`);

    const client = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false },
    });
    const { error: signInError } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError)
      throw new Error(`user sign-in failed: ${signInError.message}`);
    return client;
  })();
  return nonAdminSessionPromise;
}
