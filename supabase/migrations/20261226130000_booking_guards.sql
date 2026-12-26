-- Booking guards found in the December 2026 review.
--
-- 1. Private departures were readable by anyone through the API (date, price, party size), and one
--    whose registration was opened could be booked by anyone holding its id.
-- 2. cancel_registration let the holder of a booking link cancel a PAID booking directly in the
--    database, with no refund and without the cancellation fee. It now only releases an unpaid hold.
-- 3. Moving a departure left the old date (and trail name) on its bookings, so the pay page, the
--    confirmation page and the customer's history showed the wrong day.
-- 4. A participant could be added (and charged) on a cancelled departure.
-- 5. A same-day void can come back with the original charge's transaction id. The refund row then hit
--    the unique (provider, provider_ref) and was silently not recorded.
-- 6. The refund target is "the most recent charge", but the rows were read in no particular order.
-- 7. Public forms had no upper length on free text.
--
-- create or replace keeps the existing grants.

-- 1. Private departures: admins only. The existing public read policy is not named the same in every
--    database, so every read policy that isn't about admins is replaced, whatever it is called.
do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'departures'
      and cmd = 'SELECT'
      and qual not like '%is_admin()%'
  loop
    execute format('drop policy %I on public.departures', p.policyname);
  end loop;
end;
$$;

drop policy if exists "departures: public read" on public.departures;
create policy "departures: public read" on public.departures
  for select using (is_private = false or (select public.is_admin()));

-- 1 + 7.
CREATE OR REPLACE FUNCTION public.book_trip(p_departure_id uuid, p_registrant_name text, p_phone text, p_email text, p_participants_count integer, p_accept_policy boolean, p_sign_waiver boolean, p_marketing_opt_in boolean DEFAULT false)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  c_deposit_percent constant integer := 100;          -- #30/#40: v1 charges the full amount
  c_hold_minutes    constant integer := 40;            -- #44: Cardcom session (~30) + buffer (~10)
  c_policy_version  constant text    := '2026-08-13';  -- #31/#59: cancellation-policy (#13) text version
  c_waiver_version  constant text    := '2026-08-19';  -- #59: signed-waiver text version (git-frozen)

  v_departure      public.departures;
  v_taken          integer;
  v_remaining      integer;
  v_trail_name     text;
  v_total_amount   numeric;
  v_deposit_amount numeric;
  v_customer_id    uuid;
  v_row            public.bookings;
begin
  if p_participants_count is null or p_participants_count < 1 then
    raise exception 'participants_count must be at least 1' using errcode = 'check_violation';
  end if;

  if p_accept_policy is not true or p_sign_waiver is not true then
    raise exception 'the mandatory consents must be accepted to book' using errcode = 'check_violation';
  end if;

  if length(p_registrant_name) > 200 or length(p_phone) > 50 or length(p_email) > 320 then
    raise exception 'contact details are too long' using errcode = 'check_violation';
  end if;

  select * into v_departure
  from public.departures
  where id = p_departure_id
  for update;

  if not found then
    raise exception 'departure % not found', p_departure_id using errcode = 'no_data_found';
  end if;

  -- A private trip is sold only through the admin's pay-link.
  if v_departure.status <> 'open' or v_departure.is_private then
    raise exception 'departure is not open for booking' using errcode = 'check_violation';
  end if;

  -- Public self-serve auto-closes at the deadline (#53); the admin-create path (#32) skips this.
  if now() >= public.departure_effective_close(
       v_departure.date, v_departure.departure_time, v_departure.registration_closes_at) then
    raise exception 'registration is closed for this departure' using errcode = 'check_violation';
  end if;

  select coalesce(sum(participants_count), 0) into v_taken
  from public.bookings
  where departure_id = p_departure_id
    and (status = 'confirmed'
         or (status = 'held' and hold_expires_at > now()));

  v_remaining := v_departure.max_capacity - v_taken;
  if p_participants_count > v_remaining then
    raise exception 'only % seats remaining', greatest(v_remaining, 0)
      using errcode = 'check_violation';
  end if;

  v_total_amount   := v_departure.price * p_participants_count;
  v_deposit_amount := round(v_total_amount * c_deposit_percent / 100.0);

  if v_deposit_amount <= 0 or v_deposit_amount > v_total_amount then
    raise exception 'deposit_amount % must be between 1 and total %', v_deposit_amount, v_total_amount
      using errcode = 'check_violation';
  end if;

  select name into v_trail_name from public.trails where id = v_departure.trail_id;

  v_customer_id := public.match_or_create_customer(
    p_registrant_name, p_phone, p_email, 'checkout');

  if p_marketing_opt_in is true then
    update public.customers
    set marketing_opt_in         = true,
        marketing_consent_at     = now(),
        marketing_consent_source = 'checkout',
        updated_at               = now()
    where id = v_customer_id;
  end if;

  insert into public.bookings (
    departure_id, trail_id, trail_name, trip_date,
    registrant_name, phone, email, participants_count,
    price_per_person, total_amount, deposit_amount,
    policy_accepted_at, policy_version, waiver_signed_at, waiver_version,
    customer_id,
    status, hold_expires_at, created_by
  )
  values (
    v_departure.id, v_departure.trail_id, coalesce(v_trail_name, ''), v_departure.date,
    p_registrant_name, p_phone, p_email, p_participants_count,
    v_departure.price, v_total_amount, v_deposit_amount,
    now(), c_policy_version, now(), c_waiver_version,
    v_customer_id,
    'held', now() + make_interval(mins => c_hold_minutes), auth.uid()
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- 7.
CREATE OR REPLACE FUNCTION public.submit_lead(p_name text, p_email text, p_phone text, p_message text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_id          uuid;
  v_customer_id uuid;
begin
  if coalesce(trim(p_name), '') = '' then
    raise exception 'name is required' using errcode = 'check_violation';
  end if;
  if coalesce(trim(p_email), '') = '' or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'a valid email is required' using errcode = 'check_violation';
  end if;
  if coalesce(trim(p_phone), '') = '' then
    raise exception 'phone is required' using errcode = 'check_violation';
  end if;

  if length(p_name) > 200 or length(p_phone) > 50 or length(p_email) > 320 or length(p_message) > 5000 then
    raise exception 'contact details are too long' using errcode = 'check_violation';
  end if;

  v_customer_id := public.match_or_create_customer(
    trim(p_name), trim(p_phone), lower(trim(p_email)), 'lead_form');

  insert into public.leads (name, email, phone, message, source, customer_id)
  values (
    trim(p_name),
    lower(trim(p_email)),
    trim(p_phone),
    nullif(trim(p_message), ''),
    'contact_form',
    v_customer_id
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- 2.
CREATE OR REPLACE FUNCTION public.cancel_registration(p_id uuid, p_access_token uuid)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_row public.bookings;
begin
  update public.bookings
  set status = 'cancelled',
      cancelled_at = now(),
      cancellation_reason = 'customer_request'
  where id = p_id
    and access_token = p_access_token
    and status = 'held'
  returning * into v_row;

  if not found then
    raise exception 'booking not found or not awaiting payment' using errcode = 'no_data_found';
  end if;
  return v_row;
end;
$$;

-- 4.
CREATE OR REPLACE FUNCTION public.admin_create_booking(p_departure_id uuid, p_registrant_name text, p_phone text, p_email text, p_participants_count integer)
 RETURNS bookings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  c_admin_hold_days constant integer := 7;  -- pay-link validity window before the seat releases

  v_departure    public.departures;
  v_taken        integer;
  v_remaining    integer;
  v_trail_name   text;
  v_total_amount numeric;
  v_customer_id  uuid;
  v_row          public.bookings;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = 'insufficient_privilege';
  end if;

  if coalesce(trim(p_registrant_name), '') = '' then
    raise exception 'registrant name is required' using errcode = 'check_violation';
  end if;
  if coalesce(trim(p_phone), '') = '' then
    raise exception 'phone is required' using errcode = 'check_violation';
  end if;
  if p_participants_count is null or p_participants_count < 1 then
    raise exception 'participants_count must be at least 1' using errcode = 'check_violation';
  end if;

  select * into v_departure
  from public.departures
  where id = p_departure_id
  for update;

  if not found then
    raise exception 'departure % not found', p_departure_id using errcode = 'no_data_found';
  end if;

  if v_departure.status = 'cancelled' then
    raise exception 'departure is cancelled' using errcode = 'check_violation';
  end if;

  -- Capacity is the one guard the admin path keeps (never oversell a seat). No open/closed or
  -- deadline check: the admin can add a late participant after public sales closed (#53).
  select coalesce(sum(participants_count), 0) into v_taken
  from public.bookings
  where departure_id = p_departure_id
    and (status = 'confirmed'
         or (status = 'held' and hold_expires_at > now()));

  v_remaining := v_departure.max_capacity - v_taken;
  if p_participants_count > v_remaining then
    raise exception 'only % seats remaining', greatest(v_remaining, 0)
      using errcode = 'check_violation';
  end if;

  v_total_amount := v_departure.price * p_participants_count;
  if v_total_amount <= 0 then
    raise exception 'total amount must be positive' using errcode = 'check_violation';
  end if;

  select name into v_trail_name from public.trails where id = v_departure.trail_id;

  v_customer_id := public.match_or_create_customer(
    p_registrant_name, p_phone, p_email, 'admin');

  insert into public.bookings (
    departure_id, trail_id, trail_name, trip_date,
    registrant_name, phone, email, participants_count,
    price_per_person, total_amount, deposit_amount,
    customer_id,
    status, hold_expires_at, created_by
  )
  values (
    v_departure.id, v_departure.trail_id, coalesce(v_trail_name, ''), v_departure.date,
    p_registrant_name, p_phone, p_email, p_participants_count,
    v_departure.price, v_total_amount, v_total_amount,
    v_customer_id,
    'held', now() + make_interval(days => c_admin_hold_days), auth.uid()
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- 6.
CREATE OR REPLACE FUNCTION public.admin_begin_cancellation(p_booking_id uuid, p_reason text)
 RETURNS TABLE(did_cancel boolean, amount_paid numeric, charge_provider_ref text, departure_date date, participants_count integer, status_before text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_booking public.bookings;
  v_amount_paid numeric := 0;
  v_charge_ref text := null;
  v_dep_date date;
  r record;
begin
  -- Privileged action: only the admin may cancel/refund (#15). security definer bypasses RLS, so
  -- gate explicitly.
  if not public.is_admin() then
    raise exception 'admin only' using errcode = 'insufficient_privilege';
  end if;

  if p_reason is null
     or p_reason not in ('customer_request', 'admin', 'departure_cancelled') then
    raise exception 'invalid cancellation reason: %', p_reason using errcode = 'check_violation';
  end if;

  -- Lock the booking so concurrent cancels serialize here — only one can transition it.
  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'booking % not found', p_booking_id using errcode = 'no_data_found';
  end if;

  -- Net paid + the charge txn to refund against, derived under the lock (ledger: deposit/balance
  -- add, refund subtracts; the refund targets the most recent charge carrying a provider_ref).
  for r in
    select kind, amount, provider_ref
    from public.payments
    where booking_id = p_booking_id and status = 'succeeded'
    order by created_at
  loop
    if r.kind = 'refund' then
      v_amount_paid := v_amount_paid - r.amount;
    else
      v_amount_paid := v_amount_paid + r.amount;
      if r.provider_ref is not null then v_charge_ref := r.provider_ref; end if;
    end if;
  end loop;
  if v_amount_paid < 0 then v_amount_paid := 0; end if;

  select d.date into v_dep_date
  from public.departures d where d.id = v_booking.departure_id;

  -- OUT params returned in every branch, so the caller always sees a consistent snapshot.
  status_before       := v_booking.status;
  amount_paid         := v_amount_paid;
  charge_provider_ref := v_charge_ref;
  departure_date      := v_dep_date;
  participants_count  := v_booking.participants_count;

  -- Already cancelled (or a concurrent caller won the lock first): no transition, caller must NOT
  -- refund. Idempotent — a retried bulk cancel is harmless.
  if v_booking.status = 'cancelled' then
    did_cancel := false;
    return next;
    return;
  end if;

  update public.bookings
  set status              = 'cancelled',
      cancelled_at        = now(),
      cancellation_reason = p_reason,
      updated_at          = now()
  where id = p_booking_id;

  did_cancel := true;
  return next;
end;
$$;

-- 5.
CREATE OR REPLACE FUNCTION public.admin_record_refund(p_booking_id uuid, p_refund_amount numeric, p_refund_provider_ref text, p_provider text DEFAULT 'cardcom'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_ref text := p_refund_provider_ref;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = 'insufficient_privilege';
  end if;
  if p_refund_amount is null or p_refund_amount <= 0 then
    raise exception 'refund amount must be positive' using errcode = 'check_violation';
  end if;

  -- A void may be reported under the charge's own id: keep the two ledger rows apart.
  if exists (
    select 1 from public.payments
    where provider = p_provider and provider_ref = v_ref and kind <> 'refund'
  ) then
    v_ref := 'refund-' || v_ref;
  end if;

  -- Idempotent on the payments UNIQUE(provider, provider_ref): a retry of the same Cardcom refund
  -- transaction records at most one ledger row (mirrors record_payment_and_confirm).
  insert into public.payments
    (booking_id, kind, amount, status, provider, provider_ref, paid_at, created_by)
  values
    (p_booking_id, 'refund', p_refund_amount, 'succeeded', p_provider,
     v_ref, now(), auth.uid())
  on conflict (provider, provider_ref) do nothing;
end;
$$;

-- 3. Bookings that still stand follow their departure. Cancelled and expired ones keep what they were.
create or replace function public.sync_bookings_with_departure()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.bookings
  set trip_date  = new.date,
      trail_id   = new.trail_id,
      trail_name = coalesce((select name from public.trails where id = new.trail_id), trail_name),
      updated_at = now()
  where departure_id = new.id
    and status in ('held', 'confirmed');
  return new;
end;
$$;

revoke execute on function public.sync_bookings_with_departure() from public, anon, authenticated;

drop trigger if exists sync_bookings_with_departure on public.departures;
create trigger sync_bookings_with_departure
  after update of date, trail_id on public.departures
  for each row
  when (old.date is distinct from new.date or old.trail_id is distinct from new.trail_id)
  execute function public.sync_bookings_with_departure();

-- Bookings whose departure was already moved before this trigger existed.
update public.bookings b
set trip_date = d.date, updated_at = now()
from public.departures d
where d.id = b.departure_id
  and b.status in ('held', 'confirmed')
  and b.trip_date is distinct from d.date;
