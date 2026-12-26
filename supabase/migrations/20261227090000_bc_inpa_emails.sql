-- Migration: bc_inpa_emails — intake of the INPA's automatic emails (Black Canyon admin section).
--
-- A script in the business Gmail account forwards each INPA email to /api/inpa-email, which parses
-- it and stores ONLY the extracted facts here (type, reference, date, seats, price). The email text,
-- subject, names and addresses are never stored; `gmail_message_id` lets the admin open the original
-- in Gmail. A stored email changes nothing until an admin applies it.
--
-- Also adds the reservation status `cancelled_by_us`: a request WE withdrew before the INPA
-- approved it. (Withdrawing an approved one stays an approved `cancel` change, as before.)
--
-- NOT applied to the cloud projects by this change — see docs/pre-launch-checklist.md.

-- ============================================================================
-- Reservation status: cancelled_by_us
-- ============================================================================

alter table public.bc_authority_reservations
  drop constraint bc_authority_reservations_status_check;
alter table public.bc_authority_reservations
  add constraint bc_authority_reservations_status_check
  check (status in ('not_submitted', 'submitted', 'confirmed', 'rejected',
                    'cancelled_by_authority', 'cancelled_by_us'));

-- Every write path runs as an RPC that updates the row, so one trigger covers them all: a request we
-- withdrew is final (a new request is a new reservation).
create function public.bc_guard_withdrawn_reservation()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  raise exception 'התיאום בוטל לבקשתכם. לבקשה חדשה הוסיפו תיאום חדש.' using errcode = 'check_violation';
end;
$$;

create trigger bc_authority_reservations_withdrawn_final
  before update on public.bc_authority_reservations
  for each row
  when (old.status = 'cancelled_by_us' and new.status <> 'cancelled_by_us')
  execute function public.bc_guard_withdrawn_reservation();

-- ============================================================================
-- Table
-- ============================================================================

create table public.bc_inpa_emails (
  id               uuid primary key default gen_random_uuid(),
  -- Unique, so a resend by the script can never create a second row.
  gmail_message_id text not null unique check (gmail_message_id ~ '^[0-9a-f]{10,32}$'),
  received_at      timestamptz not null,
  -- Whether Gmail authenticated the sender (DMARC/DKIM). False is shown to the admin as a warning.
  sender_verified  boolean not null,
  kind             text not null
                     check (kind in ('submitted', 'confirmed', 'cancelled_by_us', 'unrecognized')),
  -- Why the email needs manual handling; set exactly when kind = 'unrecognized'.
  problem          text check (problem in ('unknown_type', 'other_site', 'missing_reference',
                                           'missing_date', 'date_mismatch', 'missing_seats',
                                           'conflicting_details')),
  reference        text check (reference ~ '^[A-Z]{2,8}-[0-9]{4,10}$'),
  tour_date        date,
  seats            integer check (seats between 1 and 200),
  price_per_seat   numeric(10,2) check (price_per_seat >= 0),
  status           text not null default 'pending'
                     check (status in ('pending', 'applied', 'dismissed')),
  -- The reservation the email was applied to.
  reservation_id   uuid references public.bc_authority_reservations (id) on delete restrict,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint inpa_email_problem_iff_unrecognized
    check ((kind = 'unrecognized') = (problem is not null)),
  constraint inpa_email_recognized_is_complete
    check (kind = 'unrecognized' or (reference is not null and tour_date is not null)),
  constraint inpa_email_request_has_seats
    check (kind not in ('submitted', 'confirmed') or seats is not null),
  constraint inpa_email_applied_has_reservation
    check ((status = 'applied') = (reservation_id is not null))
);

create index bc_inpa_emails_pending_idx
  on public.bc_inpa_emails (received_at) where status = 'pending';
create index bc_inpa_emails_reservation_idx on public.bc_inpa_emails (reservation_id);

create trigger bc_inpa_emails_set_updated_at
  before update on public.bc_inpa_emails
  for each row execute function public.bc_set_updated_at();
create trigger bc_inpa_emails_audit
  after insert or update on public.bc_inpa_emails
  for each row execute function public.bc_audit();

-- Admins read; they change a row only through the RPCs below. The intake endpoint (service role)
-- can add rows and nothing else.
alter table public.bc_inpa_emails enable row level security;

create policy "bc_inpa_emails: admin select" on public.bc_inpa_emails
  for select to authenticated using (public.is_admin());

revoke all on public.bc_inpa_emails from public, anon, authenticated, service_role;
grant select on public.bc_inpa_emails to authenticated;
grant select, insert on public.bc_inpa_emails to service_role;

-- ============================================================================
-- Internal steps of bc_apply_inpa_email (not callable from the API)
-- ============================================================================

-- "Waiting for approval": record the request. A reservation the admin already typed in
-- is linked as is, provided the seats agree.
create function public.bc_inpa_apply_submitted(
  p_email public.bc_inpa_emails, p_reservation public.bc_authority_reservations)
returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  v_created public.bc_authority_reservations;
begin
  if p_reservation.id is not null then
    if p_reservation.seats_requested <> p_email.seats then
      raise exception 'התיאום כבר רשום עם מספר מקומות אחר. בדקו אותו וסמנו את המייל כטופל.'
        using errcode = 'check_violation';
    end if;
    return p_reservation.id;
  end if;

  v_created := public.bc_add_reservation(p_email.tour_date, jsonb_build_object(
    'seats', p_email.seats, 'status', 'submitted', 'reference', p_email.reference,
    'amount_due', p_email.price_per_seat * p_email.seats));
  return v_created.id;
end;
$$;

-- "Your order was approved": confirm the reservation, or create it confirmed if the earlier email
-- never reached us.
create function public.bc_inpa_apply_confirmed(
  p_email public.bc_inpa_emails, p_reservation public.bc_authority_reservations)
returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  v_created       public.bc_authority_reservations;
  v_seats_now     integer;
  v_has_cancel    boolean;
begin
  if p_reservation.id is null then
    v_created := public.bc_add_reservation(p_email.tour_date, jsonb_build_object(
      'seats', p_email.seats, 'status', 'confirmed', 'reference', p_email.reference,
      'amount_due', p_email.price_per_seat * p_email.seats));
    return v_created.id;
  end if;

  if p_reservation.status <> 'confirmed' then
    perform public.bc_confirm_reservation(p_reservation.id, p_email.seats);
    return p_reservation.id;
  end if;

  -- Already confirmed by hand: nothing to change, as long as the email agrees with it.
  select p_reservation.seats_approved + coalesce(sum(seats_delta), 0),
         coalesce(bool_or(kind = 'cancel'), false)
    into v_seats_now, v_has_cancel
  from public.bc_authority_changes
  where reservation_id = p_reservation.id and status = 'approved';
  if v_has_cancel or v_seats_now <> p_email.seats then
    raise exception 'התיאום כבר אושר עם נתונים אחרים. רשמו שינוי מול הרשות וסמנו את המייל כטופל.'
      using errcode = 'check_violation';
  end if;
  return p_reservation.id;
end;
$$;

-- "Cancelled at your request". The amount due is left alone: a late cancellation is still charged.
create function public.bc_inpa_apply_cancelled(
  p_email public.bc_inpa_emails, p_reservation public.bc_authority_reservations)
returns uuid
language plpgsql
set search_path to 'public'
as $$
declare
  v_change public.bc_authority_changes;
begin
  if p_reservation.id is null then
    raise exception 'לא נמצא תיאום עם מספר ההזמנה הזה.' using errcode = 'no_data_found';
  end if;

  if p_reservation.status in ('cancelled_by_us', 'cancelled_by_authority') then
    return p_reservation.id;
  end if;

  if p_reservation.status <> 'confirmed' then
    update public.bc_authority_reservations
    set status = 'cancelled_by_us', cancelled_at = p_email.received_at
    where id = p_reservation.id;
    return p_reservation.id;
  end if;

  select * into v_change from public.bc_authority_changes
  where reservation_id = p_reservation.id and kind = 'cancel' and status in ('approved', 'requested')
  order by (status = 'approved') desc, created_at
  limit 1;
  if v_change.id is null then
    v_change := public.bc_add_change(p_reservation.id, 'cancel', 0, p_email.reference);
  end if;
  perform public.bc_decide_change(v_change.id, 'approved');
  return p_reservation.id;
end;
$$;

-- ============================================================================
-- RPCs
-- ============================================================================

-- Apply one email to its reservation. Idempotent: applying again returns the same reservation.
create function public.bc_apply_inpa_email(p_id uuid)
returns public.bc_authority_reservations
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email          public.bc_inpa_emails;
  v_ids            uuid[];
  v_reservation    public.bc_authority_reservations;
  v_day            date;
  v_reservation_id uuid;
begin
  perform public.bc_require_admin();
  select * into v_email from public.bc_inpa_emails where id = p_id for update;
  if not found then
    raise exception 'המייל לא נמצא.' using errcode = 'no_data_found';
  end if;

  if v_email.status = 'applied' then
    select * into v_reservation from public.bc_authority_reservations where id = v_email.reservation_id;
    return v_reservation;
  end if;
  if v_email.status = 'dismissed' then
    raise exception 'המייל כבר סומן כטופל.' using errcode = 'check_violation';
  end if;
  if v_email.kind = 'unrecognized' then
    raise exception 'המייל לא זוהה ולכן צריך לטפל בו ידנית.' using errcode = 'check_violation';
  end if;

  -- Two emails about one new reference must not both create it.
  perform pg_advisory_xact_lock(hashtextextended('bc_inpa_email:' || v_email.reference, 0));
  select array_agg(id) into v_ids from public.bc_authority_reservations
  where upper(btrim(reference)) = v_email.reference;
  if cardinality(v_ids) > 1 then
    raise exception 'יש כמה תיאומים עם מספר ההזמנה הזה. טפלו במייל ידנית.' using errcode = 'check_violation';
  end if;

  if cardinality(v_ids) = 1 then
    v_reservation := public.bc_lock_reservation(v_ids[1]);
    select date into v_day from public.bc_tour_days where id = v_reservation.tour_day_id;
    if v_day <> v_email.tour_date then
      raise exception 'התאריך במייל שונה מתאריך התיאום במערכת.' using errcode = 'check_violation';
    end if;
  end if;

  v_reservation_id := case v_email.kind
    when 'submitted' then public.bc_inpa_apply_submitted(v_email, v_reservation)
    when 'confirmed' then public.bc_inpa_apply_confirmed(v_email, v_reservation)
    else public.bc_inpa_apply_cancelled(v_email, v_reservation)
  end;

  if v_reservation.id is null then
    update public.bc_authority_reservations
    set source = 'email', external_source = 'inpa', external_id = v_email.reference
    where id = v_reservation_id;
  end if;

  update public.bc_inpa_emails
  set status = 'applied', reservation_id = v_reservation_id
  where id = p_id;

  select * into v_reservation from public.bc_authority_reservations where id = v_reservation_id;
  return v_reservation;
end;
$$;

-- Take an email off the list without changing any reservation. Idempotent.
create function public.bc_dismiss_inpa_email(p_id uuid)
returns public.bc_inpa_emails
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email public.bc_inpa_emails;
begin
  perform public.bc_require_admin();
  select * into v_email from public.bc_inpa_emails where id = p_id for update;
  if not found then
    raise exception 'המייל לא נמצא.' using errcode = 'no_data_found';
  end if;
  if v_email.status = 'applied' then
    raise exception 'המייל כבר עודכן במערכת.' using errcode = 'check_violation';
  end if;

  update public.bc_inpa_emails set status = 'dismissed' where id = p_id returning * into v_email;
  return v_email;
end;
$$;

revoke execute on function
  public.bc_guard_withdrawn_reservation(),
  public.bc_inpa_apply_submitted(public.bc_inpa_emails, public.bc_authority_reservations),
  public.bc_inpa_apply_confirmed(public.bc_inpa_emails, public.bc_authority_reservations),
  public.bc_inpa_apply_cancelled(public.bc_inpa_emails, public.bc_authority_reservations)
  from public, anon, authenticated;

revoke execute on function
  public.bc_apply_inpa_email(uuid), public.bc_dismiss_inpa_email(uuid)
  from public, anon;
grant execute on function
  public.bc_apply_inpa_email(uuid), public.bc_dismiss_inpa_email(uuid)
  to authenticated;
