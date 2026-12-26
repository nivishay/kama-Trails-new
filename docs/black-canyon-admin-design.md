# Black Canyon (הנקיק השחור) — Admin Panel Extension: Design & Implementation Plan

**Audience:** Claude Code, working inside the `kama-Trails-new` repo (Next.js 16 + Supabase).
**Status:** approved direction, ready to implement in phases. One PR per phase.
**Language note:** this doc is English (matching the repo's own docs); every user-facing string is Hebrew and is
given verbatim below. Do not translate UI strings.

---

## 0. Read this first

### 0.1 What we are building
Port a finished, separate Django app ("KamaTrails", **Tier 1**, never deployed) into the existing admin panel
(`/admin`) of this repo, **screen by screen, additively**. The Django app manages the Black Canyon tour:

- seats the nature authority (INPA, רשות הטבע והגנים) approved per date (reservations, supplements, changes, cancellations);
- customer bookings against those seats, partial/full cancellation, attendance;
- money owed to the INPA and by customers;
- calendar + "needs checking" flags + change history + CSV export.

The Django app has **no production data**, so there is **no data migration** — only a re-implementation.

### 0.2 Where the reference code is
The user will place the Django project at `docs/reference/kamatrails-django/` (read-only reference; **do not
deploy it, do not import from it, do not edit it**). All "source of truth" pointers below are relative to it.
If it is missing, stop and ask the user to add it. The files that define behaviour:

| Concern | Django source |
|---|---|
| Data model & constraints | `bookings/models.py`, `bookings/choices.py` |
| Seat/capacity rules | `bookings/services/capacity.py` |
| Flags, day status, attention list | `bookings/services/attention.py` |
| Cancellation deadline | `bookings/services/deadlines.py` |
| Debts (INPA + customers) | `bookings/services/debts.py` |
| All writes | `bookings/services/operations.py` |
| Phones / Hebrew dates | `bookings/services/phones.py`, `hebrew_dates.py` |
| Change log text | `bookings/services/history.py` |
| Form validation | `bookings/forms.py` |
| Screens | `bookings/views/*.py`, `templates/**` |
| Tests to port | `bookings/tests/test_services.py`, `test_constraints.py`, `test_views.py` |
| Retention / export / demo data | `bookings/management/commands/*.py` |

### 0.3 Non-negotiable ground rules
1. **Additive only.** New tables, new functions, new routes, new modules. Do **not** alter existing tables, RPCs,
   routes, or behaviour. The only edits to existing files in the early phases are: one sidebar entry
   (`src/app/admin/(dashboard)/admin-sidebar.tsx`), the pre-launch checklist, and docs. If you find yourself
   modifying existing booking/departure/payment code, stop — that belongs to a later, separate phase (§11).
2. **Follow `CLAUDE.md`** (clear names, no magic values, functions < ~50 lines, ≤ 3 params, guard clauses,
   validate at boundaries, tests for every non-trivial unit, regression test per bug, no dead code, no secrets).
3. **Follow existing patterns — read them before writing anything:**
   - migrations: `supabase/migrations/20260921120000_admin_cancel_and_refund.sql` (security-definer RPC gated by
     `public.is_admin()`, row locks, idempotency) and `20260815140000_leads_capture.sql`,
     `20260927120000_partner_logos.sql` (RLS shape for admin-managed tables);
   - server data access: `src/lib/admin/*.ts` using `createSupabaseServerClient()` (never the service-role client in
     a user-request path — see header of `src/lib/supabase/service.ts`);
   - pages/actions: `src/app/admin/(dashboard)/leads/*`, `bookings/*`, `departures/*`;
   - integration tests: `test/reservation/admin-cancel.integration.test.ts` and its helpers.
   - Next.js 16 conventions already used in the repo (e.g. `params` is a Promise, `src/proxy.ts` instead of
     middleware, typed routes via `Route` — run `npx next typegen` before `tsc`).
4. **Migrations are authored as files only.** Do **not** apply them to the cloud Supabase projects. Record every
   new migration under the right section of `docs/pre-launch-checklist.md` (apply to Preview
   `kama_trails_preview` first, then main `kama_trails`, before merging code that depends on it).
5. **Everything is Hebrew, RTL, mobile-first.** The admin (Stav) uses this on a phone.
6. **Time zone: `Asia/Jerusalem`** for every "today", deadline and greeting. Dates are plain `date` values in the
   DB. Reuse/extend `src/lib/format/timezone.ts` (`ISRAEL_TIME_ZONE`); never use the server's local time.
7. **Money:** `numeric(10,2)` in the DB, ILS only. In TS, do arithmetic in integer agorot inside the pure logic
   (round once at the edge) so sums never drift. A missing amount is **"not set", never 0**.
8. **Two-factor auth is out of scope** (explicitly not wanted). Use the existing admin auth (proxy + role check
   in the dashboard layout + RLS).

### 0.4 First step of every session
Run `git status`, read `CLAUDE.md`, `DECISIONS.md` (skim), `docs/pre-launch-checklist.md`, and check whether
`docs/admin-redesign-plan.md` work is merged into the current branch (it adds a dashboard calendar and
cancel/refund flows). Do not duplicate it; the Black Canyon section is a **separate section** next to it.

---

## 1. Scope

**In scope (phases 1–7):** everything in §8 (screens), §4–§6 (data, security, writes), §7 (logic), tests, docs.

**Explicitly out of scope:**
- Merging Black Canyon bookings with the existing `departures`/`bookings` (decision: **separate now, unify later**, §11).
- Making the INPA approved-seat count drive a departure's `max_capacity` (part of the later unification).
- Email intake / website connection ("Tier 2" in the Django README). We only keep the nullable
  `external_source`/`external_id` columns + unique index so Tier 2 needs no migration.
  _Update: INPA email intake was built later; see [`inpa-email-setup.md`](inpa-email-setup.md)._
- 2FA, public pages, WhatsApp/e-mail messaging, payments through Cardcom for these bookings.

---

## 2. Naming & structure

Table prefix **`bc_`** ("Black Canyon"). Routes under **`/admin/black-canyon`**. Code under
`src/lib/admin/black-canyon/` (logic + data access) and `src/app/admin/(dashboard)/black-canyon/` (UI).
Tests: unit next to code (`*.test.ts`), integration in `test/black-canyon/*.integration.test.ts` (the existing
`vitest.integration.config.mts` glob `test/**/*.integration.test.ts` already picks them up, and the CI "DB
integration tests" job already runs that script — no workflow change needed; confirm once).

```
src/lib/admin/black-canyon/
  types.ts            # enums as const maps + Hebrew labels + row types (no I/O)
  capacity.ts         # approvedSeats, isCommitted, seatCounts, totals            (pure)
  deadlines.ts        # cancellationDeadline, deadlineIsNear                      (pure)
  attention.ts        # summarizeDay, statusLabel, attentionItem, flags           (pure)
  debts.ts            # authorityDebts, customerDebt, customerOpenAmount          (pure)
  phones.ts           # normalize/display/search digits for IL phones             (pure)
  hebrew-dates.ts     # short/long Hebrew date, weekday, month names              (pure)
  change-log.ts       # audit row -> Hebrew sentence                              (pure)
  money.ts            # agorot helpers, ils() formatter                           (pure)
  data.ts / *.ts      # server-side reads/writes (Supabase RPC/queries) — thin
src/app/admin/(dashboard)/black-canyon/
  layout.tsx          # section tabs
  page.tsx            # home ("מבט כללי")
  calendar/[year]/[month]/page.tsx   (+ calendar/page.tsx redirect to current month)
  day/new/page.tsx
  day/[date]/page.tsx
  day/[date]/reservations/new/page.tsx
  reservations/[id]/page.tsx         # detail: changes + payments (new, see §8.9)
  reservations/[id]/confirm/page.tsx
  reservations/[id]/cancelled-by-authority/page.tsx
  bookings/page.tsx | new/page.tsx | [id]/edit/page.tsx | [id]/cancel/page.tsx
  bookings/availability/route.ts     # GET JSON for the live seat strip
  export/bookings/route.ts           # CSV download
  debts/page.tsx
  settings/page.tsx                  # business rules + absence reasons
```

Reuse the existing UI kit (`src/components/ui/*`, Tailwind tokens from `globals.css`: `bg-card`, `border-border`,
`text-ink`, `text-muted-foreground`, `bg-primary`). Add black-canyon-only components under
`src/components/admin/black-canyon/` (pill, stat card, seat bar, day cell).

---

## 3. Domain glossary (add to `CONTEXT.md` as a new "Black Canyon / INPA" section in phase 1)

- **Tour day (`bc_tour_days`)** — a date on which tours run. Several INPA reservations and tours may share one date.
- **Tour (`bc_tours`)** — one group on a date. A default tour (`הנקיק השחור`) is created with every tour day.
  (UI only ever uses the default tour, exactly like the Django UI; `guide` / `internal_capacity` are kept in the schema.)
- **Authority reservation (תיאום ברשות)** — one INPA reservation. The first on a date is `original`, later ones
  `supplement`. A supplement is **always a new row**, never an edit.
- **Authority change (שינוי מול הרשות)** — a change requested from the INPA (reduce / increase / cancel). **Only an
  approved change affects the seat count.**
- **Approved seats (מקומות שאושרו)** — seats the INPA actually approved. Computed, never stored as a counter.
- **Committed seats (מקומות שמורים)** — participants of customer bookings in status `held` or `confirmed`,
  **paid or not**. Inquiries never count.
- **Balance (יתרה)** = approved − committed. Negative = **shortfall at the INPA**.
- **Authority payment** — money paid to / refunded by the INPA for one reservation.
- **Customer booking (הזמנת לקוח)** — a customer's booking for a tour. **Cancelling is the only way to remove one (no deletes).**
- **Business rules (כללים עסקיים)** — single-row settings for values the business plan marks as *unverified*.

---

## 4. Data model (migration `…_bc_foundation.sql`)

Conventions: `id uuid pk default gen_random_uuid()`, `created_at`/`updated_at timestamptz not null default now()`
(`updated_at` maintained by a `bc_set_updated_at()` trigger), enums as `text` + `check` (repo convention, see
`docs/SCHEMA.md`), RLS **enabled on every table**. Hebrew column semantics in comments.

### 4.1 Tables

**`bc_tour_days`** — `date date not null unique`, `notes text not null default ''`.

**`bc_tours`** — `tour_day_id uuid not null → bc_tour_days on delete restrict`, `name text not null default 'הנקיק השחור'`,
`guide text not null default ''`, `internal_capacity int null check (internal_capacity >= 0)`.

**`bc_authority_reservations`**
- `tour_day_id uuid not null → bc_tour_days restrict`
- `kind text not null default 'original' check in ('original','supplement')`
- `status text not null default 'submitted' check in ('not_submitted','submitted','confirmed','rejected','cancelled_by_authority')`
- `seats_requested int not null check (seats_requested >= 0)`, `seats_approved int null check (seats_approved >= 0)`
- `reference text not null default ''`
- `requested_at / confirmed_at / cancelled_at timestamptz null`
- `amount_due numeric(10,2) null check (amount_due >= 0)`
- `source text not null default 'manual' check in ('manual','email')`
- `external_source text null`, `external_id text null`
- **constraints:** `status <> 'confirmed' or seats_approved is not null`
  (name `confirmed_reservation_has_seats_approved`); unique partial index on `(external_source, external_id)` where `external_id is not null`.

**`bc_authority_changes`** — `reservation_id → bc_authority_reservations restrict`,
`kind check in ('reduce','increase','cancel')`, `seats_delta int not null default 0`,
`status check in ('requested','approved','rejected') default 'requested'`,
`requested_at / decided_at timestamptz null`, `reference text not null default ''` (max 200 via check).

**`bc_authority_payments`** — `reservation_id → restrict`, `kind check in ('payment','refund') default 'payment'`,
`amount numeric(10,2) not null check (amount > 0)`, `paid_on date not null`, `method text not null default ''`,
`reference text not null default ''`, `note text not null default ''`.

**`bc_absence_reasons`** — `name text not null unique`, `sort_order smallint not null default 0`.
Seed (in the same migration, idempotent `on conflict do nothing`): `מזג אוויר, מחלה, ביטול מאוחר, לא הגיעו, ללא הודעה, אחר` in that order.

**`bc_bookings`** (customer bookings)
- `tour_id → bc_tours restrict`, `reservation_id → bc_authority_reservations on delete set null` (nullable, optional link)
- `contact_name text not null` (index), `phone text not null` (index; stored normalized `+972…`)
- `participants int not null`, `original_participants int not null` (set **once**, at creation)
- `seat_status check in ('inquiry','held','confirmed','cancelled') default 'held'`
- `payment_status check in ('unpaid','deposit','paid','refund_pending','refunded') default 'unpaid'`
- `price_total numeric(10,2) null`, `amount_paid numeric(10,2) not null default 0`
- `source check in ('whatsapp','phone','website','email','other') default 'phone'`
- `notes text not null default ''`
- `attended_count int null`, `absence_reason_id → bc_absence_reasons on delete set null`, `absence_note text not null default ''` (≤ 200)
- `external_source`, `external_id` (as above, unique partial index)
- **checks:** `participants >= 1`; `attended_count is null or attended_count <= participants`; `amount_paid >= 0`.

**`bc_business_rules`** — single row enforced by `id smallint primary key default 1 check (id = 1)`:
`cancellation_days_before smallint not null default 7`, `cancellation_cutoff_time time null`,
`deadline_warning_days smallint not null default 2`, `default_price_per_seat numeric(10,2) null`
("מחיר לרשות למקום"), `customer_price_per_person numeric(10,2) null` ("מחיר ללקוח למשתתף"),
`booking_retention_months smallint null`. Insert the row in the migration (`on conflict do nothing`).

### 4.2 Audit log (replaces `django-simple-history`)

`bc_audit_log`: `id bigint generated always as identity`, `table_name text`, `row_id uuid`, `op text` (`I`/`U`),
`old_row jsonb null`, `new_row jsonb`, `changed_by uuid null` (`auth.uid()`), `changed_by_label text`
(snapshot of the admin's email/name at write time), `changed_at timestamptz default now()`; index `(row_id, changed_at desc)`.
One `security definer` trigger function `bc_audit()` attached `after insert or update` to: `bc_tour_days`, `bc_tours`,
`bc_authority_reservations`, `bc_authority_changes`, `bc_authority_payments`, `bc_bookings`, `bc_business_rules`.
Only admins can read it; **nobody can write it except the trigger**; no update/delete policy (append-only).
The day page's "עדכונים אחרונים" reads it (§8.3) — fetch the day's booking ids + reservation ids, then
`bc_audit_log where row_id = any(ids) order by changed_at desc limit …`.

### 4.3 No deletes
No `DELETE` policy on any `bc_` table and `revoke delete … from authenticated, anon`. The only way to remove a
booking is `seat_status = 'cancelled'`; reservations use status. (Mirrors Django's `NoDeleteMixin`.)

### 4.4 Retention (privacy) — `bc_anonymize_old_bookings(p_dry_run boolean default false)`
Port of `anonymize_old_bookings.py`: admin-only `security definer` function. Does **nothing** while
`booking_retention_months is null`. Cutoff = today(Asia/Jerusalem) − N months (clamp day to ≤ 28, as in
`months_before`). For bookings whose tour day is before the cutoff and `contact_name <> 'לקוח (נמחק)'`: set
`contact_name='לקוח (נמחק)'`, `phone='000'`, `notes=''`, `absence_note=''`, **and scrub the same keys inside
`bc_audit_log.old_row/new_row`** for those row ids (the old values must not survive in history). Returns the
count. Dry-run only counts. Scheduling via `pg_cron` is **not** enabled in this PR; document it in the checklist.

---

## 5. Security (RLS)

For each `bc_` table: `enable row level security`; policies for `select`, `insert`, `update` using
`public.is_admin()` for both `using` and `with check`; nothing for `anon`. `bc_audit_log`: `select` for admins only.
Every RPC (§6): `security definer`, `set search_path to 'public'`, first statement
`if not public.is_admin() then raise exception 'admin only' using errcode = 'insufficient_privilege'; end if;`,
and `revoke execute … from public, anon` + `grant execute … to authenticated` (see
`20261009120000_revoke_confirm_registration_public_grant.sql` for why).
PII (names/phones) lives only in `bc_bookings` and the audit log — never log it to the console; error messages
must not echo it.

---

## 6. Writes (RPCs) — port of `operations.py`

Multi-row or invariant-bearing writes are RPCs (atomic, idempotent where possible). Each returns the affected row.
Pure validation that the UI also needs (ranges) is duplicated in TS for friendly messages, but **the DB is the authority**.

| RPC | Behaviour (from `operations.py`) |
|---|---|
| `bc_get_or_create_tour_day(p_date date)` | get-or-create the tour day **and** its default tour if none exists. |
| `bc_create_booking(p_day, p_contact_name, p_phone, p_participants, p_seat_status, p_payment_status, p_price_total, p_amount_paid, p_source, p_notes)` | → options as one `jsonb` arg (CLAUDE.md: ≤ 3 params). Creates day+tour if needed; `original_participants = participants`; if `price_total` is null and `customer_price_per_person` is set → `price × participants`; phone normalized in TS **and** length-checked in DB. |
| `bc_update_booking(p_id, p_fields jsonb)` | edit contact/status/payment/price/paid/source/notes and **move to another day** (re-point `tour_id` to that day's default tour, creating the day if needed). `participants` is **not** editable here (changes go through cancel). Reject if booking is cancelled and the change would un-cancel without intent — mirror the Django form: `cancelled` is only selectable while editing. |
| `bc_partial_cancel(p_id, p_new_participants)` | error if already cancelled; require `1 <= new < participants` (message: `הכמות החדשה צריכה להיות בין 1 ל־{participants-1}.`); set participants; clamp `attended_count` to new participants. **Never touches INPA seats.** Row-locked. |
| `bc_full_cancel(p_id)` | `seat_status='cancelled'`; idempotent; INPA seats untouched. |
| `bc_record_attendance(p_id, p_attended int null, p_reason uuid null, p_note text)` | require `0 <= attended <= participants` (message `מספר המגיעים צריך להיות בין 0 ל־{participants}.`); if `attended = participants` → clear reason **and** note; else store them. |
| `bc_add_reservation(p_day, p_opts jsonb)` | `kind = 'supplement'` if the day already has any reservation else `'original'`; default `status='confirmed'`; `seats_approved = seats` only when confirmed; `amount_due` defaults to `default_price_per_seat × seats` when not given and the rule is set; `requested_at=now()`, `confirmed_at=now()` iff confirmed. Creates the day/tour if needed. |
| `bc_confirm_reservation(p_id, p_seats_approved)` | status → `confirmed`, `seats_approved`, `confirmed_at=now()`. |
| `bc_cancel_by_authority(p_id)` | status → `cancelled_by_authority`, `cancelled_at=now()`. **Customer bookings are not changed**; the day shows the gap. |
| `bc_record_authority_payment(p_reservation_id, p_amount, p_paid_on, p_kind, p_note)` | insert payment (amount > 0; direction is `kind`). |
| `bc_add_change(p_reservation_id, p_kind, p_seats_delta, p_reference)` / `bc_decide_change(p_change_id, p_status, p_reference)` | **new vs Django UI** (Django only exposed these in its admin site). `decide` sets `decided_at`; only `requested` → `approved`/`rejected`. |

Simple settings edits (`bc_business_rules`, `bc_absence_reasons`) are plain table writes through RLS.

---

## 7. Business logic to port (pure TS, exact rules)

Port **verbatim**; then port every test in `test_services.py` / `test_constraints.py` with the same names
(`test_partial_cancel_reduces_committed_only` → `it("partial cancel reduces committed only")`, …). Inputs are plain
objects (the shapes the data layer returns), no Supabase imports in these modules.

**Seats (`capacity.ts`)**
- `approvedSeats(reservation)`: 0 unless `status === 'confirmed'`; take approved changes only; if any approved change
  has `kind === 'cancel'` → 0; else `max(seats_approved + Σ seats_delta(approved), 0)`. A *requested* change never affects it.
- `isCommitted(booking)`: `seat_status ∈ {held, confirmed}`.
- `seatCounts(day)`: `approved = Σ approvedSeats(reservations)`; committed bookings = bookings of **all tours** on the day
  that are committed; `committed = Σ participants`; `committedUnpaid = Σ participants where payment_status === 'unpaid'`;
  `balance = approved − committed`.

**Deadline (`deadlines.ts`)**: `deadline = tourDay − cancellation_days_before` (calendar days);
`deadlineIsNear = today <= deadline <= today + deadline_warning_days`. Holidays are **not** handled (plan says unverified).

**Flags & status (`attention.ts`)** — `summarizeDay(day, today, rules)`:
- `isPast = day.date < today`.
- Past: flag `attendance_missing` if any committed booking has `attended_count == null`.
- Not past: `shortfall` if balance < 0; `cancelled_by_authority` if any reservation has that status;
  `deadline_near` if balance > 0 **and** `deadlineIsNear`; `awaiting_confirmation` if any reservation is `submitted`.
- `needsAttention` = any of `{shortfall, cancelled_by_authority, deadline_near, attendance_missing}`
  (`awaiting_confirmation` is shown on the calendar but is **not** an action item).
- `fillPercent = approved ? min(100, round(100 × committed / approved)) : 0`.
- `statusLabel` — first match wins, `{text, tone}`:
  past → `חסרה נוכחות` (grey) if attendance_missing else `הסתיים` (grey);
  `בוטל ברשות` (red); `חסרים {−balance}` (red); deadline_near → `ביטול עד היום` (amber) if deadline is today else
  `ביטול עד {short date}` (amber); `ממתין לאישור` (grey); `approved > 0 && balance === 0` → `מלא` (ok); else no pill.
- `attentionItem` (title, badge): authority cancelled → `הרשות ביטלה את התיאום` / `בוטל ברשות` (red);
  shortfall → `חסרים {n} מקומות ברשות` / `פער במקומות` (red); deadline near → `{balance} מקומות פנויים אצלך` /
  `מועד הביטול: {היום|short date}` (amber); else → `לא נרשמה נוכחות` / `חסרה נוכחות` (grey).
- **Every flag has a text label, never color alone** (accessibility; keep).

**Debts (`debts.ts`)**
- `paidToAuthority(reservation)` = Σ payments − Σ refunds.
- Rows = reservations with `status === 'confirmed'`; `open = amount_due − paid` (null if `amount_due` null);
  pill: no amount → `סכום לא הוזן` (grey); `open <= 0` → `שולם` (ok); `paid > 0` → `שולם חלקית` (amber); else `פתוח` (red).
- `checkRefund` = reservations `cancelled_by_authority` with `paid > 0` (UI: "לבדוק זיכוי").
- Totals: `total_due` (only rows with amount), `total_paid` (only rows with amount), `total_open` (only positive opens),
  `amount_missing_count`.
- `customerOpenAmount(booking)`: null if `price_total` null else `max(price_total − amount_paid, 0)`.
- `customerDebt()` over **active (held/confirmed)** bookings: `total_open`, `open_count` (> 0), `price_missing_count`.

**Phones (`phones.ts`)**: `normalizeIlPhone("050-000-0101" | "0500000101" | "+972 50 000 0101") → "+972500000101"`;
`972…` → prefix `+`; leading `0` with 9–10 digits → `+972` + rest; starts with `+` → keep digits with `+`; else digits.
`displayIlPhone`: `+972500000101 → 050-000-0101` (mobile, 10 local digits), landline 9 digits → `0x-xxx-xxxx`, else unchanged.
`phoneSearchDigits`: strip non-digits, drop leading `972`, then strip leading zeros. **Do not** reuse
`src/lib/leads/phone.ts` (it is mobile-only/E.164-without-plus for WhatsApp; these bookings may be landlines).
Booking form rule: normalized phone must have ≥ 9 digits (`מספר הטלפון קצר מדי.`).

**Hebrew dates (`hebrew-dates.ts`)**: short = `15 ביולי`, long = `15 ביולי 2027`; Gregorian months in Hebrew
(`ינואר…דצמבר`); weekdays `ראשון…שבת`. Prefer `Intl.DateTimeFormat('he-IL', { timeZone: 'UTC' })` on date-only
values **if** a unit test proves it produces the identical strings; otherwise use explicit arrays like the Django code.
Reuse `src/lib/format/date.ts` helpers where they already match.

**Greeting**: hour < 12 `בוקר טוב`, < 18 `צהריים טובים`, else `ערב טוב` (hour in Asia/Jerusalem).

**Change-log text (`change-log.ts`)** — port `history.py` over audit rows (`old_row`/`new_row`):
booking: no previous → `נוספה הזמנה: {name}, {n} משתתפים`; became cancelled → `{name}: ביטול מלא ({n} מקומות)`;
participants decreased → `{name}: ביטול חלקי {old} ← {new}`; attended changed (not null) → `{name}: הגיעו {a} מתוך {n}`;
else `{name}: עודכנו פרטי ההזמנה`. Reservation: new → `נוסף תיאום {ref|"תיאום"} ({kindLabel}, {seats_requested} מקומות)`;
status changed → `תיאום {ref}: {statusLabel}`; else `תיאום {ref}: עודכנו פרטים`. User = `changed_by_label` or `מערכת`.

**Labels** (single source in `types.ts`): reservation status `טרם הוגש / ממתין לאישור / אושר / נדחה / בוטל על ידי הרשות`;
kind `מקורי / תוספת`; change kind `הקטנה / הגדלה / ביטול`; change status `התבקש / אושר / נדחה`;
payment kind `תשלום / זיכוי`; seat status `פנייה חדשה / מקום שמור / מאושר / בוטל`;
payment status `לא שולם / מקדמה / שולם / ממתין להחזר / הוחזר`; source `WhatsApp / טלפון / אתר / מייל / אחר`.

---

## 8. Screens (parity with Django, in the existing admin look)

Visual language = the existing admin (Tailwind tokens, `Card`, `Badge`, `Button`, Heebo, lime `primary`, rounded
cards). **Tones → classes** (follow the pattern in `leads/page.tsx`): `ok` → green tint, `amber` → `bg-amber-100
text-amber-700`, `red` → red tint, `grey` → `bg-muted text-muted-foreground`. Pills carry **text**. Layout is a single
column on mobile, two columns ≥ `md`. Sidebar: one new item **"הנקיק השחור"** (icon: `Mountain` from lucide) →
`/admin/black-canyon`; inside the section a tab bar: **מבט כללי · לוח שנה · הזמנות · חובות · הגדרות**.

### 8.1 Home — `/admin/black-canyon` ("מבט כללי")
- Header band: `{greeting}.` + `כל הטיולים וההזמנות שלך, בתמונה אחת.` + primary button `הזמנה חדשה +`.
- Stat cards: `טיולים קרובים החודש` (count of upcoming tour days; link to calendar) · `אושרו ברשות` (Σ approved, upcoming) ·
  `שמורים ללקוחות` (Σ committed, upcoming) · `דורש בדיקה` (count; red tint if > 0) ·
  `חוב לקוחות` (₪ + `{n} הזמנות לא שולמו במלואן` + `· {m} ללא מחיר` when > 0; links to bookings upcoming) ·
  `חוב פתוח לרשות` (₪, amber if > 0; + `{n} תיאומים ללא סכום`; links to debts).
- Window: tour days from **today − 14 days** (attendance lookback) to **today + 30 days**. `upcoming` = not past.
- Panel `כדאי לבדוק היום`: rows `[short date] [title + small "{approved} אושרו ברשות · {committed} שמורים ללקוחות"] [badge]`
  from `attentionItem` for every summary with `needsAttention`; empty → `אין כרגע תאריכים שדורשים בדיקה.`;
  footnote `תצוגת מידע בלבד. הפעולות מול הרשות והלקוחות נשארות ידניות.`
- Panel `הטיולים הקרובים`: first 4 upcoming: `{short date} · יום {weekday}` + `{committed}/{approved}` + a fill bar
  (`fillPercent`); empty → `אין טיולים ב־30 הימים הקרובים.` + link `הוספת תאריך`.

### 8.2 Calendar — `/admin/black-canyon/calendar/[year]/[month]`
- Valid ranges year 2000–2100, month 1–12, else redirect to current month. Header: prev `→`, `{month name} {year}`, next `←`,
  `היום`; filter pills `כל התאריכים` / `דורש בדיקה` (`?filter=attention` dims non-attention days).
- Grid with weekday headers `ראשון…שבת`, **week starts Sunday** (RTL), leading blanks computed as in Django.
- Day with a tour day: link cell showing day number, `הנקיק השחור`, `{approved} אושרו · {committed} שמורים`, status pill.
  Day without: `+ תיאום` link for dates ≥ today. Today has a border. Top-right button `תיאום חדש ברשות +`.
- Legend: green `מלא / הכול מאושר`, amber `מועד ביטול קרוב`, red `פער במקומות או ביטול הרשות`.
- **Do not** merge into the existing departures calendar (`month-calendar.tsx`) in this phase; keep them separate (§11).

### 8.3 Day — `/admin/black-canyon/day/[date]` (404 if no tour day)
- Back link `→ חזרה ללוח השנה`; title long Hebrew date; subtitle `הנקיק השחור · יום {weekday}`;
  when not past: buttons `הזמנת לקוח +` (prefill date) and `תיאום נוסף ליום הזה +`.
- Banner per authority-cancelled reservation: `הרשות ביטלה את תיאום {ref|"ללא אסמכתה"} ({seats} מקומות[, {date}]).
  {n} הזמנות לקוח בתאריך הזה דורשות בדיקה. עדכון הלקוחות נשאר פעולה ידנית שלך.`
- Cards — past: `מתוכננים` · `הגיעו בפועל` · `לא הגיעו` (amber if ≠). Upcoming: `אושרו ברשות (כל התיאומים)` ·
  `שמורים ללקוחות` (+ `מתוכם {n} ללא תשלום`) · (`חסרים מקומות ברשות` red | `יתרה פנויה אצלך` amber) with
  `|balance|` and `מועד ביטול: {date}` + `, עד {HH:mm}` or ` (שעה לא מאומתת)` when no cutoff time is set.
- Left panel `הזמנות לקוחות` table: לקוח · טלפון · משתתפים · סטטוס מקום · תשלום · (past: נוכחות inline form | upcoming: actions
  `עריכה` / `ביטול`). Partially cancelled bookings show `{participants} מתוך {original}`. Empty → `אין עדיין הזמנות לתאריך הזה.`
  Footnote: `מקום שמור נכלל בתפוסה גם לפני תשלום. ביטול חלקי מקטין את ההתחייבות ללקוחות בלבד ולא את המקומות ברשות.`
- Attendance inline (past days, active bookings only): number `הגיעו` (0…participants), select `סיבת אי-הגעה` (`—` default),
  note `הערה` (placeholder `אם הייתה`, ≤ 200). Server action → toast `נשמר`; errors inline. Everyone came ⇒ reason/note cleared.
- Right panel `התיאומים מול הרשות ({n})`: per reservation `{kind} · {ref|"ללא אסמכתה"}` + status pill; line: cancelled →
  `~~{seats}~~ 0 מקומות`; confirmed → `{approved} מקומות` (+ `(אושרו {x}, עם שינויים)` if they differ); else
  `התבקשו {n} מקומות`; plus `· לתשלום ₪…` when set. Actions (not past, not cancelled): `רישום אישור` (if not confirmed),
  `רישום ביטול של הרשות`, and new `פרטים` → reservation detail (§8.9). Empty → `אין תיאומים מול הרשות לתאריך הזה.`
  Footnote: `ביטול לקוח וביטול מול הרשות מתועדים בנפרד.`
- Panel `עדכונים אחרונים`: last 6 audit entries: `{text} · {d/M HH:mm} · {user}`; empty → `אין עדכונים.`

### 8.4 New tour day — `/day/new`
Date input → redirect to `…/day/[date]/reservations/new` (the first reservation creates the day).

### 8.5 Add reservation — `/day/[date]/reservations/new`
Fields: `מספר מקומות` (int ≥ 1, default 4) · `סטטוס` (`אושר ברשות` default / `הוגש, ממתין לאישור` / `טרם הוגש`) ·
`אסמכתה` (≤ 60) · `סכום לתשלום לרשות (₪)` (≥ 0, optional; help: `אם ריק, יחושב לפי המחיר למקום שבהגדרות (אם הוגדר).`).
Heading shows `תוספת` when the day already has a reservation. Success toast `התיאום נוסף` → back to the day.

### 8.6 Confirm / cancelled-by-authority
Confirm: `מקומות שאושרו` (≥ 0, default = requested) → toast `האישור נרשם`.
Cancelled-by-authority: GET shows a confirmation screen (explain customers are not auto-updated), POST → toast `נרשם ביטול על ידי הרשות`.
Both redirect to the day. Use server actions with a confirmation page (no JS confirm dialogs).

### 8.7 Bookings — list/new/edit/cancel
- **List** `/bookings`: search box `q` (name contains, **or** phone when ≥ 3 digits via `phoneSearchDigits`), status filter
  (`all` + 4 seat statuses), `?upcoming=1`. Table with `open amount` per row (`customerOpenAmount`, "not set" when null) and a header
  line with total committed people. Debounced live filtering is fine (server-rendered with URL params; no client-only state).
- **New** `/bookings/new[?date=YYYY-MM-DD]`: fields in this order: `תאריך הטיול` (date) · `שם איש הקשר` · `טלפון`
  (tel keypad) · `משתתפים` (default 2, min 1) · `סטטוס מקום` (**no** `בוטל` option on create) · `תשלום` · `מחיר כולל`
  (help: `אם ריק, יחושב לפי המחיר למשתתף שבהגדרות (אם הוגדר).`) · `שולם עד כה` · `מקור הפנייה` · `הערות`
  (placeholder: `מידע שחשוב לזכור לקראת הטיול`).
  **Live availability strip** above the form: on date change fetch `GET …/bookings/availability?day=YYYY-MM-DD`
  (route handler, admin-gated, JSON from `summarizeDay`) and show approved / committed / balance + status pill; no tour day → hide.
  Success toast `ההזמנה נשמרה: {n} מקומות ל{name}` → day page.
- **Edit** `/bookings/[id]/edit`: same form, `משתתפים` read-only (hint: `לשינוי כמות השתמשו בביטול.`), may change the date, may select `בוטל`.
- **Cancel** `/bookings/[id]/cancel`: radio `סוג הביטול`: `ביטול חלקי` / `ביטול מלא`; partial → `כמות חדשה (כרגע {n})` default `max(1, n−1)`,
  range 1…n−1; booking of 1 participant → only full. Toasts: `{name}: ביטול מלא נרשם` / `{name}: ביטול חלקי {old} ← {new}`.
  **Note:** like Django, `price_total` / `amount_paid` / `payment_status` are **not** auto-adjusted (see open questions, §12).
- **Export** `/export/bookings` (route handler, admin-only, `Cache-Control: no-store`): CSV, UTF-8 **with BOM**, filename
  `kamatrails-bookings-YYYY-MM-DD.csv`, columns in this order: `תאריך טיול, שם איש הקשר, טלפון, משתתפים, משתתפים במקור,
  סטטוס מקום, תשלום, מחיר כולל, שולם, מקור, הגיעו בפועל, סיבת אי-הגעה, הערות` (phone shown via `displayIlPhone`; empty for nulls;
  escape quotes/newlines/commas and neutralize leading `= + - @` to prevent CSV formula injection — Django didn't, we do).
  Link `ייצוא רשימה` on the bookings page (title: contains personal data).

### 8.8 Debts — `/debts`
Cards `סכום לתשלום` · `שולם` · `יתרה פתוחה` (amber if > 0). Table: תאריך טיול · תיאום · סוג · לתשלום · שולם · יתרה · מצב (pill);
row links to the day; empty → `אין תיאומים מאושרים.`; note `הסכום לתשלום הוא שדה ידני עד שמבנה החיוב של הרשות יאומת. תיאום ללא סכום מופיע כ"סכום לא הוזן".`
Panel `לבדוק זיכוי: תיאומים שבוטלו על ידי הרשות ושולם עליהם`. Form `רישום תשלום או זיכוי`: `תיאום` (confirmed or authority-cancelled
reservations, label `{ref|"ללא אסמכתה"} · dd/MM/yyyy`), `סוג`, `סכום (₪)` (≥ 1), `תאריך` (default today), `הערה / אסמכתה` (≤ 200).
Toast `נרשם {reservation}: ₪{amount}`.

### 8.9 Reservation detail (new) — `/reservations/[id]`
Django had no screen for this (only its admin site). Show reservation fields (read-only summary + edit of `reference`,
`amount_due`, `seats_requested`), its **changes** (list + form to add `הקטנה/הגדלה/ביטול` with `seats_delta` and reference; buttons
`אשר` / `דחה` for requested ones) and its **payments** (list; link to the debts form). A short note explains that only an approved
change alters the seat count and shows the resulting `approvedSeats`.

### 8.10 Settings — `/settings`
- `כללים עסקיים` form: `ימי ביטול לפני הטיול` (default 7), `שעת סיום לביטול` (optional), `כמה ימים מראש להתריע` (default 2),
  `מחיר לרשות למקום`, `מחיר ללקוח למשתתף`, `תקופת שמירת הזמנות (חודשים)` (blank = never anonymize).
  Show the `(שעה לא מאומתת)` explanation: these values are unverified business rules.
- `סיבות אי-הגעה`: add / rename / reorder (no delete if in use → hide instead, or block with message).
- Admin tool: `בדיקת הסרת פרטים` button calling `bc_anonymize_old_bookings(dry_run => true)` and showing the count.

### 8.11 Accessibility & UX
Pills have text; focus states; 44px touch targets; forms are plain `<form action={serverAction}>` with inline Hebrew errors
(`useActionState`, as the existing checkout/admin forms do); no `alert()`; dates are native `type="date"`; numbers `inputMode="numeric"`.

---

## 9. Tests

- **Unit (vitest):** port every Django service test (names in §7) + `money`, `phones` (parametrized like `test_phone_normalization`),
  `hebrew-dates`, `change-log`, CSV escaping. Pure modules only; deterministic `today`.
- **Integration (`test/black-canyon/*.integration.test.ts`, local Supabase):** constraints (`participants=0` rejected, `attended > participants`
  rejected, confirmed-without-approved rejected, duplicate `external_id` per source rejected — mirror `test_constraints.py`);
  RLS (non-admin cannot select/insert/update; **nobody** can delete); every RPC incl. idempotent re-cancel, partial-cancel range errors,
  attendance clearing, supplement vs original, default price fill; audit rows written with the right actor; anonymize function
  (dry-run count, retention unset = no-op, scrub of audit jsonb).
- **View-level smoke (port of `test_views.py`):** all pages render for an admin; anonymous → login redirect; non-admin → login redirect;
  create booking via form; partial cancel via form; attendance save; search by phone digits; export has BOM + Hebrew headers.
  Prefer Playwright only if an existing e2e harness makes it cheap; otherwise component/action tests.
- CI: no workflow change expected (see §2). If anything needs a new job, extend `.github/workflows/ci.yml` per CLAUDE.md "CI coverage".

---

## 10. Phases / PR breakdown (each PR: lint + `tsc` + unit + integration green; update checklist + docs)

| # | PR | Contents | Done when |
|---|---|---|---|
| 0 | Recon | Confirm reference code present; read patterns (§0.3); write nothing risky. Add `docs/black-canyon.md` stub linking this doc. | patterns understood, plan confirmed with user |
| 1 | DB foundation | Migration `bc_foundation` (§4 all tables, RLS, audit trigger, seed reasons/rules row, anonymize fn, grants), CONTEXT.md glossary, checklist entry, integration tests for constraints + RLS + audit. | `npm run test:integration` green locally; migration reviewed; **not applied to cloud** |
| 2 | Pure logic | §7 modules + ported unit tests. | all ported tests green, 100% of Django service tests mapped |
| 3 | RPCs + data layer | §6 RPCs (second migration), `src/lib/admin/black-canyon/*` data access, integration tests. | every RPC covered incl. error paths |
| 4 | Read-only UI | Sidebar item, section layout/tabs, home, calendar, day page (read-only: no forms yet). Dev seed (§10.1). | matches §8.1–8.3 on a seeded local DB (desktop + 390px) |
| 5 | Write UI A | New day, add reservation, confirm, cancelled-by-authority, bookings list/new/edit/cancel, availability strip, attendance inline. | full booking lifecycle usable end-to-end locally |
| 6 | Money & detail | Debts + payments form, reservation detail (changes/payments), CSV export. | §8.7 export, §8.8, §8.9 done |
| 7 | Settings & privacy | Business rules + absence reasons screens, anonymize dry-run button, docs (`docs/black-canyon.md`: how it works, ops). | parity checklist (§10.2) fully ticked |

### 10.1 Dev seed
Port `seed_demo.py` as **`supabase/seed-black-canyon-demo.sql`** (or an npm script) with dates relative to `current_date`,
all names/phones fictional. **Do not** add it to `supabase/seed.sql` (that runs on every `db reset` and must stay clean).
Never run it against cloud projects; refuse to run unless a `current_setting`/env guard says local.

### 10.2 Parity checklist (tick in PR 7)
Overview ✔ · Calendar (+attention filter) ✔ · Day (summary cards, bookings, reservations, banner, change log) ✔ · New tour date ✔ ·
Add reservation / supplement ✔ · Confirm ✔ · Cancelled by authority ✔ · Bookings list + search + filters ✔ · New / edit booking ✔ ·
Live availability ✔ · Partial/full cancel ✔ · Attendance ✔ · Debts + payment/refund ✔ · CSV export ✔ ·
Business rules ✔ · Absence reasons ✔ · Change history ✔ · No deletes ✔ · Retention/anonymize ✔ · Hebrew + RTL + mobile ✔.

---

## 11. Later (NOT now): unification with departures/bookings
Documented here only so today's schema doesn't block it. Idea: a Black Canyon `departure` links to a `bc_tour_day`; the
INPA approved-seat count caps that departure's `max_capacity`; public bookings and `bc_bookings` converge (one booking table,
extra nullable columns for attendance/customer debt); the day page merges into the departures admin. Needs its own design
doc and decisions (price/payment model, who is the source of truth for capacity). **Keep `bc_bookings.external_source/external_id`
and use plain `uuid` ids so a later merge is a data migration, not a redesign.**

## 12. Open questions (do not decide silently — ask the user, default shown)
1. Should partial cancellation adjust `price_total`/`payment_status`/`amount_paid`? **Default: no** (identical to Django).
2. Is `payment_status` meant to be derived from `amount_paid` vs `price_total`? **Default: independent manual field** (identical to Django).
3. Retention period and whether to schedule anonymization with `pg_cron`. **Default: unset / not scheduled.**
4. Exact INPA cancellation policy (days, cutoff, holidays). **Default: rules table, 7 days, no time, no holidays.**
5. Do we want to expose `guide` / `internal_capacity` per tour in the UI? **Default: schema only.**
6. Absence-reason delete behaviour when in use. **Default: block with a message.**

## 13. Definition of done (whole project)
All §8 screens live behind admin auth; §10.2 checklist ticked; unit + integration tests green in CI; no existing table/route/RPC
changed except the one sidebar entry; `docs/pre-launch-checklist.md` lists every migration to apply (Preview → prod) and every
env/ops step; docs updated (`CONTEXT.md`, `docs/black-canyon.md`); the Django reference folder is untouched and not deployed.
