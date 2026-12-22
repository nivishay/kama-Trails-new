-- Status guards on the authority-reservation RPCs (found in review).
--
-- 1. bc_confirm_reservation accepted any status. Re-confirming a confirmed reservation overwrote
--    seats_approved while approved changes still stacked on top (20 + approved +5, re-confirmed
--    with 25 → 30 approved), bypassing "after approval, seats change only through a change".
--    Confirming an authority-cancelled reservation silently revived it with a stale cancelled_at.
--    Now: only not_submitted / submitted / rejected can be confirmed (design §8.5 offers the
--    action only then).
-- 2. bc_add_change / bc_decide_change ignored the reservation's status, so a change approved
--    before confirmation would start counting once confirmed. Changes only exist against a
--    confirmed reservation.
-- create or replace keeps the existing grants (authenticated only, admin-gated inside).

create or replace function public.bc_confirm_reservation(p_id uuid, p_seats_approved integer)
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
  v_reservation := public.bc_lock_reservation(p_id);
  if v_reservation.status = 'confirmed' then
    raise exception 'התיאום כבר אושר. לשינוי מספר המקומות רשמו שינוי מול הרשות.'
      using errcode = 'check_violation';
  end if;
  if v_reservation.status = 'cancelled_by_authority' then
    raise exception 'התיאום בוטל על ידי הרשות ולא ניתן לאשר אותו.' using errcode = 'check_violation';
  end if;

  update public.bc_authority_reservations
  set status = 'confirmed', seats_approved = p_seats_approved, confirmed_at = now()
  where id = p_id
  returning * into v_reservation;
  return v_reservation;
end;
$$;

create or replace function public.bc_add_change(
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
  v_delta       integer := coalesce(p_seats_delta, 0);
  v_reservation public.bc_authority_reservations;
  v_change      public.bc_authority_changes;
begin
  perform public.bc_require_admin();
  if p_kind = 'reduce' and v_delta >= 0 then
    raise exception 'הקטנה צריכה להיות מספר שלילי.' using errcode = 'check_violation';
  elsif p_kind = 'increase' and v_delta <= 0 then
    raise exception 'הגדלה צריכה להיות מספר חיובי.' using errcode = 'check_violation';
  elsif p_kind = 'cancel' then
    v_delta := 0;
  end if;
  v_reservation := public.bc_lock_reservation(p_reservation_id);
  if v_reservation.status <> 'confirmed' then
    raise exception 'אפשר לרשום שינוי רק לתיאום שאושר.' using errcode = 'check_violation';
  end if;

  insert into public.bc_authority_changes (reservation_id, kind, seats_delta, requested_at, reference)
  values (p_reservation_id, p_kind, v_delta, now(), coalesce(p_reference, ''))
  returning * into v_change;
  return v_change;
end;
$$;

create or replace function public.bc_decide_change(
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
  v_change      public.bc_authority_changes;
  v_reservation public.bc_authority_reservations;
begin
  perform public.bc_require_admin();
  if p_status not in ('approved', 'rejected') then
    raise exception 'ההחלטה חייבת להיות אישור או דחייה.' using errcode = 'check_violation';
  end if;

  select * into v_change from public.bc_authority_changes where id = p_change_id;
  if not found then
    raise exception 'השינוי לא נמצא.' using errcode = 'no_data_found';
  end if;
  -- Lock order: reservation, then change (same as bc_add_change), so the two cannot deadlock.
  v_reservation := public.bc_lock_reservation(v_change.reservation_id);
  select * into v_change from public.bc_authority_changes where id = p_change_id for update;

  if v_change.status = p_status then
    return v_change;
  end if;
  if v_change.status <> 'requested' then
    raise exception 'השינוי כבר נקבע.' using errcode = 'check_violation';
  end if;
  if v_reservation.status <> 'confirmed' then
    raise exception 'התיאום אינו מאושר, ולכן אי אפשר להחליט על השינוי.'
      using errcode = 'check_violation';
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
