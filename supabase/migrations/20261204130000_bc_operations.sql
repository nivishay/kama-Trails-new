-- Migration: bc_operations — Black Canyon admin section, phase 3 (writes).
--
-- Every multi-row or invariant-bearing write the screens perform, as admin-only RPCs
-- (port of operations.py; design §6). Additive: depends on 20261204120000_bc_foundation.sql and
-- changes nothing that exists.
--
-- Shape of every RPC:
--   • security definer, search_path = public, first statement is the admin gate;
--   • the target row is locked (FOR UPDATE) before it is read, so concurrent writes serialize;
--   • writes are idempotent where that is meaningful (re-cancel, re-decide);
--   • returns the affected row.
-- Validation messages are Hebrew and never echo customer data. The CHECK constraints from the
-- foundation migration stay the last line of defence.
--
-- NOT applied to the cloud projects by this PR — see docs/pre-launch-checklist.md.

-- ============================================================================
-- Internal helpers (not callable by API roles)
-- ============================================================================

create function public.bc_require_admin()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- Lock and return a booking, or fail with a clear (data-free) message.
create function public.bc_lock_booking(p_id uuid)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_booking public.bc_bookings;
begin
  select * into v_booking from public.bc_bookings where id = p_id for update;
  if not found then
    raise exception 'ההזמנה לא נמצאה.' using errcode = 'no_data_found';
  end if;
  return v_booking;
end;
$$;

create function public.bc_lock_reservation(p_id uuid)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reservation public.bc_authority_reservations;
begin
  select * into v_reservation from public.bc_authority_reservations where id = p_id for update;
  if not found then
    raise exception 'התיאום לא נמצא.' using errcode = 'no_data_found';
  end if;
  return v_reservation;
end;
$$;

-- The first (oldest) tour of a day — the only one the UI uses.
create function public.bc_default_tour_id(p_tour_day_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select id from public.bc_tours
  where tour_day_id = p_tour_day_id
  order by created_at, id
  limit 1;
$$;

-- A phone must have at least 9 digits once normalized (the app normalizes; the DB re-checks).
create function public.bc_check_phone(p_phone text)
returns void
language plpgsql
immutable
set search_path to 'public'
as $$
begin
  if char_length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 9 then
    raise exception 'מספר הטלפון קצר מדי.' using errcode = 'check_violation';
  end if;
end;
$$;

revoke execute on function
  public.bc_require_admin(), public.bc_lock_booking(uuid), public.bc_lock_reservation(uuid),
  public.bc_default_tour_id(uuid), public.bc_check_phone(text)
  from public, anon, authenticated;

-- ============================================================================
-- Tour days
-- ============================================================================

-- Get-or-create the tour day AND its default tour. Locks the day row so two concurrent callers
-- cannot each create a default tour.
create function public.bc_get_or_create_tour_day(p_date date)
returns public.bc_tour_days
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_day public.bc_tour_days;
begin
  perform public.bc_require_admin();
  if p_date is null then
    raise exception 'חסר תאריך.' using errcode = 'check_violation';
  end if;

  insert into public.bc_tour_days (date) values (p_date) on conflict (date) do nothing;
  select * into v_day from public.bc_tour_days where date = p_date for update;

  if public.bc_default_tour_id(v_day.id) is null then
    insert into public.bc_tours (tour_day_id) values (v_day.id);
  end if;
  return v_day;
end;
$$;

-- ============================================================================
-- Customer bookings
-- ============================================================================

-- p_options keys: day, contact_name, phone, participants (required);
--   seat_status, payment_status, price_total, amount_paid, source, notes (optional).
-- `original_participants` is set ONCE, here. A missing price is filled from the business rules.
create function public.bc_create_booking(p_options jsonb)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_day          public.bc_tour_days;
  v_participants integer := (p_options ->> 'participants')::integer;
  v_price        numeric(10,2) := (p_options ->> 'price_total')::numeric;
  v_per_person   numeric(10,2);
  v_booking      public.bc_bookings;
begin
  perform public.bc_require_admin();
  if coalesce(trim(p_options ->> 'contact_name'), '') = '' then
    raise exception 'חסר שם איש קשר.' using errcode = 'check_violation';
  end if;
  perform public.bc_check_phone(p_options ->> 'phone');
  if v_participants is null or v_participants < 1 then
    raise exception 'מספר המשתתפים צריך להיות לפחות 1.' using errcode = 'check_violation';
  end if;

  v_day := public.bc_get_or_create_tour_day((p_options ->> 'day')::date);

  if v_price is null then
    select customer_price_per_person into v_per_person from public.bc_business_rules where id = 1;
    if v_per_person is not null then
      v_price := v_per_person * v_participants;
    end if;
  end if;

  insert into public.bc_bookings (
    tour_id, contact_name, phone, participants, original_participants, seat_status,
    payment_status, price_total, amount_paid, source, notes
  ) values (
    public.bc_default_tour_id(v_day.id),
    trim(p_options ->> 'contact_name'),
    p_options ->> 'phone',
    v_participants,
    v_participants,
    coalesce(p_options ->> 'seat_status', 'held'),
    coalesce(p_options ->> 'payment_status', 'unpaid'),
    v_price,
    coalesce((p_options ->> 'amount_paid')::numeric, 0),
    coalesce(p_options ->> 'source', 'phone'),
    coalesce(p_options ->> 'notes', '')
  )
  returning * into v_booking;
  return v_booking;
end;
$$;

-- Edit a booking. Only keys PRESENT in p_fields change (so price_total may be set back to null).
-- Editable: contact_name, phone, seat_status, payment_status, price_total, amount_paid, source,
-- notes, and `day` (moves the booking to that day's default tour). `participants` is NOT editable
-- here — a count change goes through bc_partial_cancel. A cancelled booking stays cancelled unless
-- seat_status is explicitly sent.
create function public.bc_update_booking(p_id uuid, p_fields jsonb)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_booking public.bc_bookings;
  v_day     public.bc_tour_days;
begin
  perform public.bc_require_admin();
  if p_fields ? 'participants' or p_fields ? 'original_participants' then
    raise exception 'לשינוי כמות השתמשו בביטול.' using errcode = 'check_violation';
  end if;

  v_booking := public.bc_lock_booking(p_id);

  if p_fields ? 'contact_name' then
    if coalesce(trim(p_fields ->> 'contact_name'), '') = '' then
      raise exception 'חסר שם איש קשר.' using errcode = 'check_violation';
    end if;
    v_booking.contact_name := trim(p_fields ->> 'contact_name');
  end if;
  if p_fields ? 'phone' then
    perform public.bc_check_phone(p_fields ->> 'phone');
    v_booking.phone := p_fields ->> 'phone';
  end if;
  if p_fields ? 'seat_status'     then v_booking.seat_status    := p_fields ->> 'seat_status'; end if;
  if p_fields ? 'payment_status'  then v_booking.payment_status := p_fields ->> 'payment_status'; end if;
  if p_fields ? 'price_total'     then v_booking.price_total    := (p_fields ->> 'price_total')::numeric; end if;
  if p_fields ? 'amount_paid'     then v_booking.amount_paid    := (p_fields ->> 'amount_paid')::numeric; end if;
  if p_fields ? 'source'          then v_booking.source         := p_fields ->> 'source'; end if;
  if p_fields ? 'notes'           then v_booking.notes          := coalesce(p_fields ->> 'notes', ''); end if;
  if p_fields ? 'day' then
    v_day := public.bc_get_or_create_tour_day((p_fields ->> 'day')::date);
    v_booking.tour_id := public.bc_default_tour_id(v_day.id);
  end if;

  update public.bc_bookings
  set contact_name   = v_booking.contact_name,
      phone          = v_booking.phone,
      seat_status    = v_booking.seat_status,
      payment_status = v_booking.payment_status,
      price_total    = v_booking.price_total,
      amount_paid    = v_booking.amount_paid,
      source         = v_booking.source,
      notes          = v_booking.notes,
      tour_id        = v_booking.tour_id
  where id = p_id
  returning * into v_booking;
  return v_booking;
end;
$$;

-- Reduce a booking's participants. Changes what is committed to the customer ONLY — never the
-- INPA's approved seats. Prior attendance is clamped to the new count.
create function public.bc_partial_cancel(p_id uuid, p_new_participants integer)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_booking public.bc_bookings;
begin
  perform public.bc_require_admin();
  v_booking := public.bc_lock_booking(p_id);

  if v_booking.seat_status = 'cancelled' then
    raise exception 'ההזמנה כבר בוטלה.' using errcode = 'check_violation';
  end if;
  if p_new_participants is null
     or p_new_participants < 1
     or p_new_participants >= v_booking.participants then
    raise exception 'הכמות החדשה צריכה להיות בין 1 ל־%.', v_booking.participants - 1
      using errcode = 'check_violation';
  end if;

  update public.bc_bookings
  set participants   = p_new_participants,
      -- least() ignores NULL, so an unrecorded attendance must be kept NULL explicitly.
      attended_count = case when attended_count is null then null
                            else least(attended_count, p_new_participants) end
  where id = p_id
  returning * into v_booking;
  return v_booking;
end;
$$;

-- Cancel the whole booking. Idempotent. INPA seats are untouched.
create function public.bc_full_cancel(p_id uuid)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_booking public.bc_bookings;
begin
  perform public.bc_require_admin();
  v_booking := public.bc_lock_booking(p_id);
  if v_booking.seat_status = 'cancelled' then
    return v_booking;
  end if;

  update public.bc_bookings set seat_status = 'cancelled' where id = p_id returning * into v_booking;
  return v_booking;
end;
$$;

-- Record how many actually arrived (NULL clears it) and why the others did not. When everyone
-- came, the reason and note are cleared too.
create function public.bc_record_attendance(
  p_id       uuid,
  p_attended integer,
  p_reason   uuid default null,
  p_note     text default ''
)
returns public.bc_bookings
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_booking      public.bc_bookings;
  v_everyone_came boolean;
begin
  perform public.bc_require_admin();
  v_booking := public.bc_lock_booking(p_id);

  if p_attended is not null and (p_attended < 0 or p_attended > v_booking.participants) then
    raise exception 'מספר המגיעים צריך להיות בין 0 ל־%.', v_booking.participants
      using errcode = 'check_violation';
  end if;

  v_everyone_came := p_attended is not null and p_attended = v_booking.participants;
  update public.bc_bookings
  set attended_count    = p_attended,
      absence_reason_id = case when v_everyone_came then null else p_reason end,
      absence_note      = case when v_everyone_came then '' else coalesce(p_note, '') end
  where id = p_id
  returning * into v_booking;
  return v_booking;
end;
$$;

-- ============================================================================
-- INPA reservations
-- ============================================================================

-- p_opts keys: seats (required, >= 1); status (default 'confirmed'), reference, amount_due.
-- The first reservation on a day is `original`, every later one `supplement` (always a new row).
create function public.bc_add_reservation(p_day date, p_opts jsonb)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_day         public.bc_tour_days;
  v_seats       integer := (p_opts ->> 'seats')::integer;
  v_status      text := coalesce(p_opts ->> 'status', 'confirmed');
  v_amount_due  numeric(10,2) := (p_opts ->> 'amount_due')::numeric;
  v_per_seat    numeric(10,2);
  v_confirmed   boolean := v_status = 'confirmed';
  v_reservation public.bc_authority_reservations;
begin
  perform public.bc_require_admin();
  if v_seats is null or v_seats < 1 then
    raise exception 'מספר המקומות צריך להיות לפחות 1.' using errcode = 'check_violation';
  end if;

  -- get_or_create locks the day row, so two concurrent adds cannot both become `original`.
  v_day := public.bc_get_or_create_tour_day(p_day);

  if v_amount_due is null then
    select default_price_per_seat into v_per_seat from public.bc_business_rules where id = 1;
    if v_per_seat is not null then
      v_amount_due := v_per_seat * v_seats;
    end if;
  end if;

  insert into public.bc_authority_reservations (
    tour_day_id, kind, status, seats_requested, seats_approved, reference, amount_due,
    requested_at, confirmed_at
  ) values (
    v_day.id,
    case when exists (select 1 from public.bc_authority_reservations where tour_day_id = v_day.id)
         then 'supplement' else 'original' end,
    v_status,
    v_seats,
    case when v_confirmed then v_seats end,
    coalesce(p_opts ->> 'reference', ''),
    v_amount_due,
    now(),
    case when v_confirmed then now() end
  )
  returning * into v_reservation;
  return v_reservation;
end;
$$;

create function public.bc_confirm_reservation(p_id uuid, p_seats_approved integer)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reservation public.bc_authority_reservations;
begin
  perform public.bc_require_admin();
  if p_seats_approved is null or p_seats_approved < 0 then
    raise exception 'מספר המקומות שאושרו לא יכול להיות שלילי.' using errcode = 'check_violation';
  end if;
  perform public.bc_lock_reservation(p_id);

  update public.bc_authority_reservations
  set status = 'confirmed', seats_approved = p_seats_approved, confirmed_at = now()
  where id = p_id
  returning * into v_reservation;
  return v_reservation;
end;
$$;

-- The INPA cancelled. Customer bookings are NOT changed — the day shows the gap. Idempotent: a
-- repeat keeps the original cancelled_at.
create function public.bc_cancel_by_authority(p_id uuid)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reservation public.bc_authority_reservations;
begin
  perform public.bc_require_admin();
  v_reservation := public.bc_lock_reservation(p_id);
  if v_reservation.status = 'cancelled_by_authority' then
    return v_reservation;
  end if;

  update public.bc_authority_reservations
  set status = 'cancelled_by_authority', cancelled_at = now()
  where id = p_id
  returning * into v_reservation;
  return v_reservation;
end;
$$;

-- Money paid to / refunded by the INPA. The amount is always positive; the direction is p_kind.
create function public.bc_record_authority_payment(
  p_reservation_id uuid,
  p_amount         numeric,
  p_paid_on        date,
  p_kind           text default 'payment',
  p_note           text default ''
)
returns public.bc_authority_payments
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c_max_note_length constant integer := 200;
  v_payment public.bc_authority_payments;
begin
  perform public.bc_require_admin();
  if p_amount is null or p_amount <= 0 then
    raise exception 'הסכום צריך להיות גדול מאפס.' using errcode = 'check_violation';
  end if;
  if p_paid_on is null then
    raise exception 'חסר תאריך.' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(p_note, '')) > c_max_note_length then
    raise exception 'ההערה ארוכה מדי.' using errcode = 'check_violation';
  end if;
  perform public.bc_lock_reservation(p_reservation_id);

  insert into public.bc_authority_payments (reservation_id, kind, amount, paid_on, note)
  values (p_reservation_id, p_kind, p_amount, p_paid_on, coalesce(p_note, ''))
  returning * into v_payment;
  return v_payment;
end;
$$;

-- ============================================================================
-- Authority changes (new vs the Django UI, which only had these in its admin site)
-- ============================================================================

-- Request a change from the INPA. The sign of the delta must match the kind, so a typo cannot turn
-- a reduction into an increase: reduce < 0, increase > 0, cancel = 0 (ignored).
create function public.bc_add_change(
  p_reservation_id uuid,
  p_kind           text,
  p_seats_delta    integer,
  p_reference      text default ''
)
returns public.bc_authority_changes
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_delta  integer := coalesce(p_seats_delta, 0);
  v_change public.bc_authority_changes;
begin
  perform public.bc_require_admin();
  if p_kind = 'reduce' and v_delta >= 0 then
    raise exception 'הקטנה צריכה להיות מספר שלילי.' using errcode = 'check_violation';
  elsif p_kind = 'increase' and v_delta <= 0 then
    raise exception 'הגדלה צריכה להיות מספר חיובי.' using errcode = 'check_violation';
  elsif p_kind = 'cancel' then
    v_delta := 0;
  end if;
  perform public.bc_lock_reservation(p_reservation_id);

  insert into public.bc_authority_changes (reservation_id, kind, seats_delta, requested_at, reference)
  values (p_reservation_id, p_kind, v_delta, now(), coalesce(p_reference, ''))
  returning * into v_change;
  return v_change;
end;
$$;

-- Approve or reject a REQUESTED change. Re-sending the same decision is a no-op; flipping an
-- already-decided change is refused (record a new change instead).
create function public.bc_decide_change(
  p_change_id uuid,
  p_status    text,
  p_reference text default null
)
returns public.bc_authority_changes
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_change public.bc_authority_changes;
begin
  perform public.bc_require_admin();
  if p_status not in ('approved', 'rejected') then
    raise exception 'ההחלטה חייבת להיות אישור או דחייה.' using errcode = 'check_violation';
  end if;

  select * into v_change from public.bc_authority_changes where id = p_change_id for update;
  if not found then
    raise exception 'השינוי לא נמצא.' using errcode = 'no_data_found';
  end if;
  if v_change.status = p_status then
    return v_change;
  end if;
  if v_change.status <> 'requested' then
    raise exception 'השינוי כבר נקבע.' using errcode = 'check_violation';
  end if;

  update public.bc_authority_changes
  set status = p_status,
      decided_at = now(),
      reference = coalesce(p_reference, reference)
  where id = p_change_id
  returning * into v_change;
  return v_change;
end;
$$;

-- ============================================================================
-- Grants: callable by signed-in users only (each RPC re-checks is_admin())
-- ============================================================================

revoke execute on function
  public.bc_get_or_create_tour_day(date),
  public.bc_create_booking(jsonb),
  public.bc_update_booking(uuid, jsonb),
  public.bc_partial_cancel(uuid, integer),
  public.bc_full_cancel(uuid),
  public.bc_record_attendance(uuid, integer, uuid, text),
  public.bc_add_reservation(date, jsonb),
  public.bc_confirm_reservation(uuid, integer),
  public.bc_cancel_by_authority(uuid),
  public.bc_record_authority_payment(uuid, numeric, date, text, text),
  public.bc_add_change(uuid, text, integer, text),
  public.bc_decide_change(uuid, text, text)
  from public, anon;

grant execute on function
  public.bc_get_or_create_tour_day(date),
  public.bc_create_booking(jsonb),
  public.bc_update_booking(uuid, jsonb),
  public.bc_partial_cancel(uuid, integer),
  public.bc_full_cancel(uuid),
  public.bc_record_attendance(uuid, integer, uuid, text),
  public.bc_add_reservation(date, jsonb),
  public.bc_confirm_reservation(uuid, integer),
  public.bc_cancel_by_authority(uuid),
  public.bc_record_authority_payment(uuid, numeric, date, text, text),
  public.bc_add_change(uuid, text, integer, text),
  public.bc_decide_change(uuid, text, text)
  to authenticated;
