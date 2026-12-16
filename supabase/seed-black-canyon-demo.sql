-- Demo data for the Black Canyon (bc_*) admin section — LOCAL DEVELOPMENT AND DEMOS ONLY.
--
-- Port of Django's seed_demo.py. Every name and phone number is fictional, and every date is
-- relative to today (Asia/Jerusalem), so the screens always show a realistic mix: a finished tour
-- with attendance, one still missing attendance, a deadline today, a shortfall, an authority
-- cancellation, and a reservation awaiting confirmation.
--
-- DELIBERATELY NOT part of supabase/seed.sql (that runs on every `db reset` and must stay clean).
-- Never run it against a cloud project. It refuses unless you opt in explicitly:
--
--   PGOPTIONS="-c bc.demo_seed_confirmed=local-only" \
--     psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/seed-black-canyon-demo.sql
--
-- Add `-c bc.demo_seed_reset=yes` to PGOPTIONS to wipe existing bc_* data first; without it the
-- script stops if any tour day already exists. (`npm run seed:black-canyon-demo` does the above.)

do $seed$
declare
  c_today          constant date := (now() at time zone 'Asia/Jerusalem')::date;
  c_price_person   constant numeric := 250;
  c_deposit_person constant numeric := 100;
  c_inpa_seat      constant numeric := 100;
  v_names text[] := array['יעל רוזן','איתי לוי','מיכל הדר','נועם כהן','דנה ברק',
                          'עומר לביא','רותם אשכנזי','שירה אביב','גיא פרידמן','ליאור סגל'];
  v_sizes   integer[] := array[4,6,4,3,5,2,3];
  v_payment text[]    := array['paid','unpaid','deposit'];
  v_sources text[]    := array['whatsapp','phone','website'];
  v_phone_counter integer := 100;
  v_res uuid;
begin
  -- ---- Guards --------------------------------------------------------------------------------
  if current_setting('bc.demo_seed_confirmed', true) is distinct from 'local-only' then
    raise exception 'Refusing to seed demo data. This is for LOCAL development only; see the header of this file.';
  end if;

  if current_setting('bc.demo_seed_reset', true) = 'yes' then
    delete from public.bc_authority_payments;
    delete from public.bc_authority_changes;
    delete from public.bc_bookings;
    delete from public.bc_authority_reservations;
    delete from public.bc_tours;
    delete from public.bc_tour_days;
    delete from public.bc_audit_log;
  elsif exists (select 1 from public.bc_tour_days) then
    raise exception 'bc_* data already exists. Re-run with bc.demo_seed_reset=yes to replace it.';
  end if;

  -- A demo actor for the change log ("מי עשה מה"); no real user is involved.
  perform set_config('request.jwt.claims', '{"email":"stav@example.com"}', true);

  update public.bc_business_rules
  set customer_price_per_person = c_price_person, default_price_per_seat = c_inpa_seat
  where id = 1;

  -- ---- Helpers (session-local; they vanish with the connection) --------------------------------
  create function pg_temp.day_id(p_date date) returns uuid language plpgsql as $f$
  declare v_id uuid;
  begin
    insert into public.bc_tour_days (date) values (p_date) on conflict (date) do nothing;
    select id into v_id from public.bc_tour_days where date = p_date;
    if not exists (select 1 from public.bc_tours where tour_day_id = v_id) then
      insert into public.bc_tours (tour_day_id) values (v_id);
    end if;
    return v_id;
  end $f$;

  create function pg_temp.reservation(p_date date, p_seats integer, p_ref text, p_status text default 'confirmed')
  returns uuid language plpgsql as $f$
  declare
    v_day uuid := pg_temp.day_id(p_date);
    v_id  uuid;
  begin
    insert into public.bc_authority_reservations
      (tour_day_id, kind, status, seats_requested, seats_approved, reference, amount_due, requested_at, confirmed_at)
    values (
      v_day,
      case when exists (select 1 from public.bc_authority_reservations where tour_day_id = v_day)
           then 'supplement' else 'original' end,
      p_status, p_seats,
      case when p_status = 'confirmed' then p_seats end,
      p_ref, 100 * p_seats, now(),
      case when p_status = 'confirmed' then now() end)
    returning id into v_id;
    return v_id;
  end $f$;

  create function pg_temp.booking(
    p_date date, p_name text, p_participants integer, p_phone text,
    p_payment text default 'paid', p_seat text default 'confirmed',
    p_source text default 'phone', p_attended integer default null, p_reason text default null)
  returns uuid language plpgsql as $f$
  declare
    v_tour  uuid;
    v_total numeric := 250 * p_participants;
    v_id    uuid;
  begin
    select t.id into v_tour from public.bc_tours t
    where t.tour_day_id = pg_temp.day_id(p_date) order by t.created_at, t.id limit 1;
    insert into public.bc_bookings
      (tour_id, contact_name, phone, participants, original_participants, seat_status,
       payment_status, price_total, amount_paid, source, attended_count, absence_reason_id)
    values (
      v_tour, p_name, p_phone, p_participants, p_participants, p_seat, p_payment, v_total,
      case p_payment when 'paid' then v_total when 'deposit' then 100 * p_participants else 0 end,
      p_source, p_attended,
      (select id from public.bc_absence_reasons where name = p_reason))
    returning id into v_id;
    return v_id;
  end $f$;

  -- ---- A past tour with attendance recorded -----------------------------------------------------
  v_res := pg_temp.reservation(c_today - 5, 20, 'NK-' || to_char(c_today - 5, 'MMDD') || '-011');
  perform pg_temp.booking(c_today - 5, 'דנה ברק',      5, '+972500000101', p_attended => 5);
  perform pg_temp.booking(c_today - 5, 'עומר לביא',    4, '+972500000102', p_attended => 2, p_reason => 'מחלה');
  perform pg_temp.booking(c_today - 5, 'נועם כהן',     3, '+972500000103', 'deposit', p_attended => 0, p_reason => 'לא הגיעו');
  perform pg_temp.booking(c_today - 5, 'רותם אשכנזי',  6, '+972500000104', p_attended => 6);
  insert into public.bc_authority_payments (reservation_id, kind, amount, paid_on, note)
  values (v_res, 'payment', 2000, c_today - 12, 'העברה');

  -- ---- A past tour whose attendance is still missing --------------------------------------------
  perform pg_temp.reservation(c_today - 2, 12, 'NK-' || to_char(c_today - 2, 'MMDD') || '-004');
  perform pg_temp.booking(c_today - 2, 'גיא פרידמן', 6, '+972500000105');
  perform pg_temp.booking(c_today - 2, 'ליאור סגל',  4, '+972500000106', 'unpaid', 'held');

  -- ---- Ordinary upcoming days: approved seats vs committed seats --------------------------------
  declare
    v_row record;
    v_left integer;
    v_i integer;
    v_size integer;
  begin
    for v_row in select * from (values (2,24,21),(9,18,18),(16,24,21),(19,26,22),(22,28,10)) as t(day_offset, seats, committed)
    loop
      perform pg_temp.reservation(c_today + v_row.day_offset, v_row.seats,
        'NK-' || to_char(c_today + v_row.day_offset, 'MMDD') || '-0' || (10 + v_row.day_offset));
      v_left := v_row.committed;
      v_i := v_row.day_offset % 5;
      while v_left > 0 loop
        v_size := least(v_left, v_sizes[(v_i % array_length(v_sizes, 1)) + 1]);
        v_phone_counter := v_phone_counter + 1;
        perform pg_temp.booking(
          c_today + v_row.day_offset,
          v_names[((v_i + v_row.day_offset % 5) % array_length(v_names, 1)) + 1],
          v_size, '+9725000' || lpad(v_phone_counter::text, 5, '0'),
          v_payment[(v_i % 3) + 1],
          case when v_i % 3 = 1 then 'held' else 'confirmed' end,
          v_sources[(v_phone_counter % 3) + 1]);
        v_left := v_left - v_size;
        v_i := v_i + 1;
      end loop;
    end loop;
  end;

  -- ---- Original + supplement, a partial cancellation, deadline TODAY ----------------------------
  v_res := pg_temp.reservation(c_today + 7, 20, 'NK-' || to_char(c_today + 7, 'MMDD') || '-027');
  perform pg_temp.reservation(c_today + 7, 6, 'NK-' || to_char(c_today + 7, 'MMDD') || '-031');
  perform pg_temp.booking(c_today + 7, 'יעל רוזן',  4, '+972500000201');
  perform pg_temp.booking(c_today + 7, 'איתי לוי',  6, '+972500000202', 'unpaid', 'held');
  perform pg_temp.booking(c_today + 7, 'מיכל הדר',  4, '+972500000203', 'deposit');
  perform pg_temp.booking(c_today + 7, 'נועם כהן',  3, '+972500000204');
  update public.bc_bookings set participants = 2
  where contact_name = 'נועם כהן' and tour_id = (select t.id from public.bc_tours t where t.tour_day_id = pg_temp.day_id(c_today + 7));
  insert into public.bc_authority_payments (reservation_id, kind, amount, paid_on, note)
  values (v_res, 'payment', 1000, c_today - 3, 'מקדמה');

  -- ---- Shortfall: more committed than approved --------------------------------------------------
  perform pg_temp.reservation(c_today + 11, 20, 'NK-' || to_char(c_today + 11, 'MMDD') || '-019');
  perform pg_temp.booking(c_today + 11, 'שירה אביב',   6, '+972500000301');
  perform pg_temp.booking(c_today + 11, 'דנה ברק',     6, '+972500000302', 'unpaid', 'held');
  perform pg_temp.booking(c_today + 11, 'עומר לביא',   5, '+972500000303', 'deposit');
  perform pg_temp.booking(c_today + 11, 'גיא פרידמן',  5, '+972500000304');

  -- ---- Cancelled by the INPA --------------------------------------------------------------------
  v_res := pg_temp.reservation(c_today + 14, 24, 'NK-' || to_char(c_today + 14, 'MMDD') || '-009');
  update public.bc_authority_reservations set status = 'cancelled_by_authority', cancelled_at = now() where id = v_res;
  perform pg_temp.booking(c_today + 14, 'דנה ברק',   5, '+972500000401');
  perform pg_temp.booking(c_today + 14, 'עומר לביא', 3, '+972500000402', 'unpaid', 'held');

  -- ---- Submitted, waiting for INPA confirmation -------------------------------------------------
  perform pg_temp.reservation(c_today + 25, 16, '', 'submitted');
  perform pg_temp.booking(c_today + 25, 'שירה אביב', 4, '+972500000501', 'unpaid', 'inquiry');
end
$seed$;
