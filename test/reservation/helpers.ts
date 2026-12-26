import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { SUPABASE_URL, ANON_KEY, SERVICE_ROLE_KEY } from './env';

// anon: the public customer path — exactly what the website uses.
export const anon: SupabaseClient = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { persistSession: false },
});
// admin: service_role, bypasses RLS — used only to arrange/inspect, never under test.
export const admin: SupabaseClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// Relative to today so the suite doesn't rot: a fixed date eventually falls
// inside the registration-closed window and every booking test fails.
const FUTURE_DEPARTURE_OFFSET_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function futureDepartureDate(): string {
  return new Date(Date.now() + FUTURE_DEPARTURE_OFFSET_DAYS * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

export interface Trail {
  id: string;
  name: string;
  price: number;
}

export interface Departure {
  id: string;
  date: string;
  max_capacity: number;
}

/** Create an isolated trail; unique slug so parallel tests never collide. */
export async function createTrail(price = 100): Promise<Trail> {
  const suffix = randomUUID().slice(0, 8);
  const { data, error } = await admin
    .from('trails')
    .insert({
      slug: `test-${suffix}`,
      name: `מסלול בדיקה ${suffix}`,
      short_name: `בדיקה ${suffix}`,
      region: 'north',
      price,
    })
    .select()
    .single();
  if (error) throw new Error(`createTrail failed: ${error.message}`);
  return data as Trail;
}

/** Create an isolated departure under a fresh trail. */
export async function createDeparture({
  maxCapacity = 4,
  status = 'open',
  price = 100,
}: { maxCapacity?: number; status?: string; price?: number } = {}): Promise<{
  trail: Trail;
  departure: Departure;
}> {
  const trail = await createTrail(price);
  const { data, error } = await admin
    .from('departures')
    .insert({
      trail_id: trail.id,
      date: futureDepartureDate(),
      departure_time: randomUUID().slice(0, 8), // keep the unique-slot constraint happy across tests
      price,
      max_capacity: maxCapacity,
      status,
    })
    .select()
    .single();
  if (error) throw new Error(`createDeparture failed: ${error.message}`);
  return { trail, departure: data as Departure };
}

/**
 * A valid book_trip call over the anon (public) path. `acceptedTerms` drives both mandatory
 * consents (policy + signed waiver); `marketingOptIn` is the optional newsletter box (#59).
 */
export function book(
  departureId: string,
  participants = 1,
  acceptedTerms = true,
  marketingOptIn = false,
) {
  return anon.rpc('book_trip', {
    p_departure_id: departureId,
    p_registrant_name: 'בודק',
    p_phone: '050-0000000',
    p_email: 'test@example.com',
    p_participants_count: participants,
    p_accept_policy: acceptedTerms,
    p_sign_waiver: acceptedTerms,
    p_marketing_opt_in: marketingOptIn,
  });
}

/**
 * Record a succeeded payment and confirm the booking, as the Cardcom webhook does.
 * Uses the service_role client — the RPC is not granted to anon/authenticated (#41).
 */
export function recordPaymentAndConfirm(
  bookingId: string,
  providerRef: string,
  amount: number,
  options: { provider?: string; documentNumber?: number; documentUrl?: string } = {},
) {
  return admin.rpc('record_payment_and_confirm', {
    p_booking_id: bookingId,
    p_provider_ref: providerRef,
    p_amount: amount,
    p_provider: options.provider ?? 'cardcom',
    p_document_number: options.documentNumber ?? null,
    p_document_url: options.documentUrl ?? null,
  });
}

/** Attach a Cardcom session id to a held booking over the anon (public) path. */
export function attachPaymentSession(
  bookingId: string,
  accessToken: string,
  sessionId: string,
) {
  return anon.rpc('attach_payment_session', {
    p_booking_id: bookingId,
    p_access_token: accessToken,
    p_session_id: sessionId,
  });
}

/** Read a booking through the public token RPC (what the return pages call). */
export function getBookingByToken(accessToken: string) {
  return anon.rpc('get_booking_by_token', { p_access_token: accessToken });
}

/** Read the payments ledger rows for a booking (service_role; RLS-exempt). */
export async function getPayments(bookingId: string) {
  const { data, error } = await admin
    .from('payments')
    .select('*')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`getPayments failed: ${error.message}`);
  return data;
}

/** Force a held booking into the expired state (simulates a lapsed hold). */
export async function markExpired(bookingId: string): Promise<void> {
  const { error } = await admin
    .from('bookings')
    .update({ status: 'expired', hold_expires_at: new Date(Date.now() - 60_000).toISOString() })
    .eq('id', bookingId);
  if (error) throw new Error(`markExpired failed: ${error.message}`);
}

export function freeSpots(departureId: string) {
  return anon.rpc('free_spots', { p_departure_id: departureId });
}

/** Force a held booking past its hold window (simulates the 15-min timeout). */
export async function expireHold(bookingId: string): Promise<void> {
  const { error } = await admin
    .from('bookings')
    .update({ hold_expires_at: new Date(Date.now() - 60_000).toISOString() })
    .eq('id', bookingId);
  if (error) throw new Error(`expireHold failed: ${error.message}`);
}

export async function getBooking(bookingId: string) {
  const { data, error } = await admin.from('bookings').select('*').eq('id', bookingId).single();
  if (error) throw new Error(`getBooking failed: ${error.message}`);
  return data;
}

/** A fresh signed-in user with no admin role, through the real auth flow. */
export async function signedUpUser(): Promise<{ client: SupabaseClient; userId: string }> {
  const email = `user-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`create user failed: ${error.message}`);

  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`sign-in failed: ${signInError.message}`);
  return { client, userId: data.user.id };
}

// A signed-in ADMIN client (auth.uid() set + profiles.role='admin'), for the admin-only RPCs
// (list_departures_admin, admin_create_booking). Provisioned once via the service-role Admin
// API and reused, so is_admin() is genuinely true rather than bypassed by service_role.
let adminSessionPromise: Promise<SupabaseClient> | undefined;

export function adminSession(): Promise<SupabaseClient> {
  adminSessionPromise ??= (async () => {
    const { client, userId } = await signedUpUser();
    const { error } = await admin.from('profiles').update({ role: 'admin' }).eq('id', userId);
    if (error) throw new Error(`promote admin failed: ${error.message}`);
    return client;
  })();
  return adminSessionPromise;
}

/** Create a private (unlisted) departure of a fresh trail, for the private-trip path (#32). */
export async function createPrivateDeparture(price = 250): Promise<{
  trail: Trail;
  departure: Departure;
}> {
  const trail = await createTrail(price);
  const { data, error } = await admin
    .from('departures')
    .insert({
      trail_id: trail.id,
      date: futureDepartureDate(),
      departure_time: randomUUID().slice(0, 8),
      price,
      max_capacity: 10,
      status: 'closed',
      is_private: true,
    })
    .select()
    .single();
  if (error) throw new Error(`createPrivateDeparture failed: ${error.message}`);
  return { trail, departure: data as Departure };
}

/** Force a departure's public registration deadline into the past (auto-close). */
export async function closeRegistrationDeadline(departureId: string): Promise<void> {
  const { error } = await admin
    .from('departures')
    .update({ registration_closes_at: new Date(Date.now() - 60_000).toISOString() })
    .eq('id', departureId);
  if (error) throw new Error(`closeRegistrationDeadline failed: ${error.message}`);
}

/** Sum of seats actually occupying capacity (confirmed + unexpired-held), read directly. */
export async function occupiedSeats(departureId: string): Promise<number> {
  const { data, error } = await admin
    .from('bookings')
    .select('participants_count, status, hold_expires_at')
    .eq('departure_id', departureId);
  if (error) throw new Error(`occupiedSeats failed: ${error.message}`);
  const now = Date.now();
  return (data ?? [])
    .filter(
      (b) =>
        b.status === 'confirmed' ||
        (b.status === 'held' && new Date(b.hold_expires_at).getTime() > now),
    )
    .reduce((sum, b) => sum + b.participants_count, 0);
}
