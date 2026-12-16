-- Migration: bc_foundation — Black Canyon (הנקיק השחור) admin section, phase 1.
--
-- Additive only: new `bc_*` tables, helper functions and policies. Nothing existing is altered.
-- Design: docs/black-canyon-admin-design.md (§4 data model, §5 security, §4.2 audit, §4.4 retention).
--
-- What the section manages: the seats the nature authority (INPA) approved per tour date, customer
-- bookings against those seats, cancellations/attendance, and the money owed to the INPA.
--
-- Conventions (docs/SCHEMA.md): uuid pk, timestamptz audit columns, enums as text + check, RLS on
-- every table, admin-only via public.is_admin(). Money is numeric(10,2), ILS only; a missing
-- amount is NULL ("not set"), never 0.
--
-- NOT applied to the cloud projects by this PR — see docs/pre-launch-checklist.md.

-- ============================================================================
-- Shared trigger: keep updated_at honest
-- ============================================================================

create function public.bc_set_updated_at()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- Tables
-- ============================================================================

-- A date on which tours run. Several INPA reservations and tours may share one date.
create table public.bc_tour_days (
  id         uuid primary key default gen_random_uuid(),
  date       date not null unique,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One group on a date. The UI only ever uses the default tour; guide/internal_capacity are kept in
-- the schema so exposing them later needs no migration.
create table public.bc_tours (
  id                uuid primary key default gen_random_uuid(),
  tour_day_id       uuid not null references public.bc_tour_days (id) on delete restrict,
  name              text not null default 'הנקיק השחור',
  guide             text not null default '',
  internal_capacity integer check (internal_capacity >= 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One INPA reservation. A supplement is ALWAYS a new row, never an edit of an existing one.
create table public.bc_authority_reservations (
  id              uuid primary key default gen_random_uuid(),
  tour_day_id     uuid not null references public.bc_tour_days (id) on delete restrict,
  kind            text not null default 'original'
                    check (kind in ('original', 'supplement')),
  status          text not null default 'submitted'
                    check (status in ('not_submitted', 'submitted', 'confirmed', 'rejected',
                                      'cancelled_by_authority')),
  seats_requested integer not null check (seats_requested >= 0),
  -- Seats the INPA actually approved. Only meaningful once confirmed (see the check below).
  seats_approved  integer check (seats_approved >= 0),
  reference       text not null default '' check (char_length(reference) <= 60),
  requested_at    timestamptz,
  confirmed_at    timestamptz,
  cancelled_at    timestamptz,
  -- What we owe the INPA for this reservation. NULL = not entered yet (shown as "not set").
  amount_due      numeric(10,2) check (amount_due >= 0),
  source          text not null default 'manual' check (source in ('manual', 'email')),
  -- Reserved for the future email-intake tier: lets an import be idempotent without a migration.
  external_source text,
  external_id     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint confirmed_reservation_has_seats_approved
    check (status <> 'confirmed' or seats_approved is not null)
);

create unique index bc_authority_reservations_external_uq
  on public.bc_authority_reservations (external_source, external_id)
  where external_id is not null;
create index bc_authority_reservations_day_idx
  on public.bc_authority_reservations (tour_day_id);

-- A change requested from the INPA (reduce / increase / cancel). Only an APPROVED change affects
-- the seat count; that rule lives in the pure TS logic (phase 2).
create table public.bc_authority_changes (
  id             uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.bc_authority_reservations (id) on delete restrict,
  kind           text not null check (kind in ('reduce', 'increase', 'cancel')),
  seats_delta    integer not null default 0,
  status         text not null default 'requested'
                   check (status in ('requested', 'approved', 'rejected')),
  requested_at   timestamptz,
  decided_at     timestamptz,
  reference      text not null default '' check (char_length(reference) <= 200),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index bc_authority_changes_reservation_idx
  on public.bc_authority_changes (reservation_id);

-- Money paid to (payment) or refunded by (refund) the INPA. Amount is always positive; the
-- direction is `kind`.
create table public.bc_authority_payments (
  id             uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.bc_authority_reservations (id) on delete restrict,
  kind           text not null default 'payment' check (kind in ('payment', 'refund')),
  amount         numeric(10,2) not null check (amount > 0),
  paid_on        date not null,
  method         text not null default '',
  reference      text not null default '',
  note           text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index bc_authority_payments_reservation_idx
  on public.bc_authority_payments (reservation_id);

-- Editable list of reasons a customer did not arrive.
create table public.bc_absence_reasons (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A customer's booking for a tour. Cancelling is the ONLY way to remove one (no deletes, §4.3).
create table public.bc_bookings (
  id                    uuid primary key default gen_random_uuid(),
  tour_id               uuid not null references public.bc_tours (id) on delete restrict,
  -- Optional link to the INPA reservation the seats come from.
  reservation_id        uuid references public.bc_authority_reservations (id) on delete set null,
  contact_name          text not null check (char_length(contact_name) <= 120),
  -- Stored normalized (+972…). The app enforces >= 9 digits; the DB only bounds the length
  -- (3 is the anonymization placeholder '000').
  phone                 text not null check (char_length(phone) between 3 and 20),
  participants          integer not null,
  -- Set once at creation; lets the UI show "3 of 5" after a partial cancellation.
  original_participants integer not null,
  seat_status           text not null default 'held'
                          check (seat_status in ('inquiry', 'held', 'confirmed', 'cancelled')),
  payment_status        text not null default 'unpaid'
                          check (payment_status in ('unpaid', 'deposit', 'paid', 'refund_pending',
                                                    'refunded')),
  -- NULL = price not set (never 0).
  price_total           numeric(10,2),
  amount_paid           numeric(10,2) not null default 0,
  source                text not null default 'phone'
                          check (source in ('whatsapp', 'phone', 'website', 'email', 'other')),
  notes                 text not null default '',
  attended_count        integer,
  absence_reason_id     uuid references public.bc_absence_reasons (id) on delete set null,
  absence_note          text not null default '' check (char_length(absence_note) <= 200),
  external_source       text,
  external_id           text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint booking_participants_at_least_one check (participants >= 1),
  constraint booking_original_participants_at_least_one check (original_participants >= 1),
  constraint booking_attended_not_more_than_participants
    check (attended_count is null or attended_count <= participants),
  constraint booking_attended_not_negative check (attended_count is null or attended_count >= 0),
  constraint booking_amount_paid_not_negative check (amount_paid >= 0),
  constraint booking_price_total_not_negative check (price_total is null or price_total >= 0)
);

create unique index bc_bookings_external_uq
  on public.bc_bookings (external_source, external_id)
  where external_id is not null;
create index bc_bookings_tour_idx          on public.bc_bookings (tour_id);
create index bc_bookings_contact_name_idx  on public.bc_bookings (contact_name);
create index bc_bookings_phone_idx         on public.bc_bookings (phone);

-- Single-row settings. The business plan marks these values as unverified, so they are data, not
-- code. `id = 1` is enforced so there can never be a second row.
create table public.bc_business_rules (
  id                        smallint primary key default 1 check (id = 1),
  cancellation_days_before  smallint not null default 7 check (cancellation_days_before >= 0),
  cancellation_cutoff_time  time,
  deadline_warning_days     smallint not null default 2 check (deadline_warning_days >= 0),
  -- "מחיר לרשות למקום" — default INPA price per seat (NULL = not set).
  default_price_per_seat    numeric(10,2) check (default_price_per_seat >= 0),
  -- "מחיר ללקוח למשתתף" — default customer price per participant (NULL = not set).
  customer_price_per_person numeric(10,2) check (customer_price_per_person >= 0),
  -- NULL = never anonymize old bookings.
  booking_retention_months  smallint check (booking_retention_months > 0),
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- Seed data (idempotent).
insert into public.bc_business_rules (id) values (1) on conflict (id) do nothing;

insert into public.bc_absence_reasons (name, sort_order) values
  ('מזג אוויר',  1),
  ('מחלה',       2),
  ('ביטול מאוחר', 3),
  ('לא הגיעו',   4),
  ('ללא הודעה',  5),
  ('אחר',        6)
on conflict (name) do nothing;

-- ============================================================================
-- updated_at triggers
-- ============================================================================

create trigger bc_tour_days_set_updated_at
  before update on public.bc_tour_days
  for each row execute function public.bc_set_updated_at();
create trigger bc_tours_set_updated_at
  before update on public.bc_tours
  for each row execute function public.bc_set_updated_at();
create trigger bc_authority_reservations_set_updated_at
  before update on public.bc_authority_reservations
  for each row execute function public.bc_set_updated_at();
create trigger bc_authority_changes_set_updated_at
  before update on public.bc_authority_changes
  for each row execute function public.bc_set_updated_at();
create trigger bc_authority_payments_set_updated_at
  before update on public.bc_authority_payments
  for each row execute function public.bc_set_updated_at();
create trigger bc_absence_reasons_set_updated_at
  before update on public.bc_absence_reasons
  for each row execute function public.bc_set_updated_at();
create trigger bc_bookings_set_updated_at
  before update on public.bc_bookings
  for each row execute function public.bc_set_updated_at();
create trigger bc_business_rules_set_updated_at
  before update on public.bc_business_rules
  for each row execute function public.bc_set_updated_at();

-- ============================================================================
-- Audit log (replaces django-simple-history) — append-only, written only by trigger
-- ============================================================================

create table public.bc_audit_log (
  id               bigint generated always as identity primary key,
  table_name       text not null,
  -- NULL only for bc_business_rules, whose key is the smallint 1 rather than a uuid.
  row_id           uuid,
  op               text not null check (op in ('I', 'U')),
  old_row          jsonb,
  new_row          jsonb not null,
  changed_by       uuid,
  -- Snapshot of the actor's email at write time, so history stays readable if the user is removed.
  changed_by_label text not null default '',
  changed_at       timestamptz not null default now()
);

create index bc_audit_log_row_idx on public.bc_audit_log (row_id, changed_at desc);

create function public.bc_audit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_new jsonb := to_jsonb(new);
begin
  -- A write that changed nothing but updated_at is not history.
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;

  insert into public.bc_audit_log
    (table_name, row_id, op, old_row, new_row, changed_by, changed_by_label)
  values (
    tg_table_name,
    case when tg_table_name = 'bc_business_rules' then null else (v_new ->> 'id')::uuid end,
    case tg_op when 'INSERT' then 'I' else 'U' end,
    v_old,
    v_new,
    auth.uid(),
    coalesce(auth.jwt() ->> 'email', '')
  );
  return null;
end;
$$;

revoke execute on function public.bc_audit() from public, anon, authenticated;

create trigger bc_tour_days_audit
  after insert or update on public.bc_tour_days
  for each row execute function public.bc_audit();
create trigger bc_tours_audit
  after insert or update on public.bc_tours
  for each row execute function public.bc_audit();
create trigger bc_authority_reservations_audit
  after insert or update on public.bc_authority_reservations
  for each row execute function public.bc_audit();
create trigger bc_authority_changes_audit
  after insert or update on public.bc_authority_changes
  for each row execute function public.bc_audit();
create trigger bc_authority_payments_audit
  after insert or update on public.bc_authority_payments
  for each row execute function public.bc_audit();
create trigger bc_bookings_audit
  after insert or update on public.bc_bookings
  for each row execute function public.bc_audit();
create trigger bc_business_rules_audit
  after insert or update on public.bc_business_rules
  for each row execute function public.bc_audit();

-- ============================================================================
-- Row level security — admin only, no deletes (§4.3, §5)
-- ============================================================================

alter table public.bc_tour_days             enable row level security;
alter table public.bc_tours                 enable row level security;
alter table public.bc_authority_reservations enable row level security;
alter table public.bc_authority_changes     enable row level security;
alter table public.bc_authority_payments    enable row level security;
alter table public.bc_absence_reasons       enable row level security;
alter table public.bc_bookings              enable row level security;
alter table public.bc_business_rules        enable row level security;
alter table public.bc_audit_log             enable row level security;

-- select / insert / update for admins on every data table. There is deliberately NO delete policy.
create policy "bc_tour_days: admin select" on public.bc_tour_days
  for select to authenticated using (public.is_admin());
create policy "bc_tour_days: admin insert" on public.bc_tour_days
  for insert to authenticated with check (public.is_admin());
create policy "bc_tour_days: admin update" on public.bc_tour_days
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_tours: admin select" on public.bc_tours
  for select to authenticated using (public.is_admin());
create policy "bc_tours: admin insert" on public.bc_tours
  for insert to authenticated with check (public.is_admin());
create policy "bc_tours: admin update" on public.bc_tours
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_authority_reservations: admin select" on public.bc_authority_reservations
  for select to authenticated using (public.is_admin());
create policy "bc_authority_reservations: admin insert" on public.bc_authority_reservations
  for insert to authenticated with check (public.is_admin());
create policy "bc_authority_reservations: admin update" on public.bc_authority_reservations
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_authority_changes: admin select" on public.bc_authority_changes
  for select to authenticated using (public.is_admin());
create policy "bc_authority_changes: admin insert" on public.bc_authority_changes
  for insert to authenticated with check (public.is_admin());
create policy "bc_authority_changes: admin update" on public.bc_authority_changes
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_authority_payments: admin select" on public.bc_authority_payments
  for select to authenticated using (public.is_admin());
create policy "bc_authority_payments: admin insert" on public.bc_authority_payments
  for insert to authenticated with check (public.is_admin());
create policy "bc_authority_payments: admin update" on public.bc_authority_payments
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_absence_reasons: admin select" on public.bc_absence_reasons
  for select to authenticated using (public.is_admin());
create policy "bc_absence_reasons: admin insert" on public.bc_absence_reasons
  for insert to authenticated with check (public.is_admin());
create policy "bc_absence_reasons: admin update" on public.bc_absence_reasons
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "bc_bookings: admin select" on public.bc_bookings
  for select to authenticated using (public.is_admin());
create policy "bc_bookings: admin insert" on public.bc_bookings
  for insert to authenticated with check (public.is_admin());
create policy "bc_bookings: admin update" on public.bc_bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- The settings row is created by this migration; admins may only edit it.
create policy "bc_business_rules: admin select" on public.bc_business_rules
  for select to authenticated using (public.is_admin());
create policy "bc_business_rules: admin update" on public.bc_business_rules
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Audit log: admins read; NOBODY writes except the security-definer trigger (no write policies).
create policy "bc_audit_log: admin select" on public.bc_audit_log
  for select to authenticated using (public.is_admin());

-- Table privileges, stated EXPLICITLY. Newer Supabase stacks no longer auto-grant new public tables
-- to the API roles (the older default did, and a from-scratch local DB follows the newer one), so
-- relying on defaults would either lock the app out or hand out more than intended. RLS above then
-- narrows these further to admins.
--   • anon: nothing at all.
--   • authenticated: read/insert/update, never delete/truncate. The audit log is read-only and the
--     single settings row can be edited but not created.
--   • service_role: full access, for trusted server-side jobs and test setup (it bypasses RLS).
revoke all on
  public.bc_tour_days, public.bc_tours, public.bc_authority_reservations,
  public.bc_authority_changes, public.bc_authority_payments, public.bc_absence_reasons,
  public.bc_bookings, public.bc_business_rules, public.bc_audit_log
  from anon, authenticated;

grant select, insert, update on
  public.bc_tour_days, public.bc_tours, public.bc_authority_reservations,
  public.bc_authority_changes, public.bc_authority_payments, public.bc_absence_reasons,
  public.bc_bookings
  to authenticated;

grant select, update on public.bc_business_rules to authenticated;
grant select on public.bc_audit_log to authenticated;

grant all on
  public.bc_tour_days, public.bc_tours, public.bc_authority_reservations,
  public.bc_authority_changes, public.bc_authority_payments, public.bc_absence_reasons,
  public.bc_bookings, public.bc_business_rules, public.bc_audit_log
  to service_role;

-- ============================================================================
-- Retention: anonymize old bookings (port of anonymize_old_bookings.py, §4.4)
-- ============================================================================

-- Replaces the contact details of bookings whose tour day is older than the retention period with
-- placeholders, and scrubs the same keys inside the audit log so the old values do not survive in
-- history. Does NOTHING while booking_retention_months is NULL. Returns how many bookings were
-- (or, with p_dry_run, would be) anonymized. Scheduling (pg_cron) is intentionally not enabled
-- here — see docs/pre-launch-checklist.md.
create function public.bc_anonymize_old_bookings(p_dry_run boolean default false)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c_placeholder_name  constant text := 'לקוח (נמחק)';
  c_placeholder_phone constant text := '000';
  v_months  smallint;
  v_today   date := (now() at time zone 'Asia/Jerusalem')::date;
  v_cutoff  date;
  v_ids     uuid[];
  v_scrub   jsonb := jsonb_build_object(
    'contact_name', c_placeholder_name,
    'phone',        c_placeholder_phone,
    'notes',        '',
    'absence_note', ''
  );
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = 'insufficient_privilege';
  end if;

  select booking_retention_months into v_months from public.bc_business_rules where id = 1;
  if v_months is null then
    return 0;
  end if;

  -- N months back, with the day clamped to <= 28 so the result is a valid date in every month.
  v_cutoff := (date_trunc('month', v_today)::date - make_interval(months => v_months))::date
              + (least(extract(day from v_today)::int, 28) - 1);

  select coalesce(array_agg(b.id), '{}') into v_ids
  from public.bc_bookings b
  join public.bc_tours t       on t.id = b.tour_id
  join public.bc_tour_days d   on d.id = t.tour_day_id
  where d.date < v_cutoff
    and b.contact_name <> c_placeholder_name;

  if p_dry_run or cardinality(v_ids) = 0 then
    return cardinality(v_ids);
  end if;

  update public.bc_bookings
  set contact_name = c_placeholder_name,
      phone        = c_placeholder_phone,
      notes        = '',
      absence_note = ''
  where id = any (v_ids);

  -- Includes the audit row the update above just wrote (its old_row still holds the real values).
  update public.bc_audit_log
  set old_row = case when old_row is null then null else old_row || v_scrub end,
      new_row = new_row || v_scrub
  where table_name = 'bc_bookings' and row_id = any (v_ids);

  return cardinality(v_ids);
end;
$$;

revoke execute on function public.bc_anonymize_old_bookings(boolean) from public, anon;
grant execute on function public.bc_anonymize_old_bookings(boolean) to authenticated;
