-- Migration: bc_settings_and_detail — Black Canyon admin section, phases 6–7.
--
-- Additive: depends on bc_foundation and bc_operations, changes nothing that exists except adding
-- one column and one constraint to bc_absence_reasons.
--   • bc_absence_reasons.is_active — reasons are hidden, never deleted (no deletes anywhere, §4.3);
--     a hidden reason stays attached to the old bookings that used it.
--   • A length check on the reason name (the screens validate too; this is the last line of defence).
--   • An audit trigger on bc_absence_reasons (settings edits are history too).
--   • bc_update_reservation — edit a reservation's reference / amount due / requested seats under a
--     row lock, with the same admin gate and Hebrew, data-free messages as the other RPCs.
--
-- NOT applied to the cloud projects by this PR — see docs/pre-launch-checklist.md.

alter table public.bc_absence_reasons
  add column is_active boolean not null default true;

alter table public.bc_absence_reasons
  add constraint bc_absence_reason_name_length
  check (char_length(btrim(name)) between 1 and 60);

create trigger bc_absence_reasons_audit
  after insert or update on public.bc_absence_reasons
  for each row execute function public.bc_audit();

-- Edit what the admin typed on a reservation. `p_fields` may hold: reference (text, ≤ 60),
-- amount_due (number ≥ 0, or null/'' to clear), seats_requested (integer ≥ 1).
-- The requested seat count can only change while the INPA has not decided: once a reservation is
-- confirmed or cancelled, seats move through an authority change, so approved seats cannot be
-- altered by a typo here.
create function public.bc_update_reservation(p_id uuid, p_fields jsonb)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reservation public.bc_authority_reservations;
  v_reference   text;
  v_amount_due  numeric(10,2);
  v_seats       integer;
begin
  perform public.bc_require_admin();
  v_reservation := public.bc_lock_reservation(p_id);

  if p_fields ? 'reference' then
    v_reference := btrim(coalesce(p_fields ->> 'reference', ''));
    if char_length(v_reference) > 60 then
      raise exception 'האסמכתה ארוכה מדי (עד 60 תווים).' using errcode = 'check_violation';
    end if;
    v_reservation.reference := v_reference;
  end if;

  if p_fields ? 'amount_due' then
    if coalesce(p_fields ->> 'amount_due', '') = '' then
      v_reservation.amount_due := null;
    else
      v_amount_due := (p_fields ->> 'amount_due')::numeric;
      if v_amount_due < 0 then
        raise exception 'הסכום לתשלום לא יכול להיות שלילי.' using errcode = 'check_violation';
      end if;
      v_reservation.amount_due := v_amount_due;
    end if;
  end if;

  if p_fields ? 'seats_requested' then
    v_seats := (p_fields ->> 'seats_requested')::integer;
    if v_seats is null or v_seats < 1 then
      raise exception 'מספר המקומות צריך להיות לפחות 1.' using errcode = 'check_violation';
    end if;
    if v_seats <> v_reservation.seats_requested
       and v_reservation.status in ('confirmed', 'cancelled_by_authority') then
      raise exception 'לשינוי כמות במקומות שאושרו השתמשו בשינוי תיאום.'
        using errcode = 'check_violation';
    end if;
    v_reservation.seats_requested := v_seats;
  end if;

  update public.bc_authority_reservations
  set reference       = v_reservation.reference,
      amount_due      = v_reservation.amount_due,
      seats_requested = v_reservation.seats_requested
  where id = p_id
  returning * into v_reservation;
  return v_reservation;
end;
$$;

revoke execute on function public.bc_update_reservation(uuid, jsonb) from public, anon;
grant execute on function public.bc_update_reservation(uuid, jsonb) to authenticated;
