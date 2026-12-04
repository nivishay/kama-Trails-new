# Black Canyon (הנקיק השחור): admin section

> **Status:** Phases 0–7 done (recon, DB foundation, pure logic, writes, read-only UI, write UI, money & reservation detail, settings & privacy). Cloud migrations are applied manually; see the pre-launch checklist.

The full design and phased plan is in [`black-canyon-admin-design.md`](black-canyon-admin-design.md).
It ports the separate, never-deployed Django "Tier 1" app into `/admin/black-canyon`, **additively**:
new `bc_*` tables, RPCs, routes and modules only. Existing tables, RPCs and routes stay unchanged.

## Reference code

The Django reference lives in a **private** repository, on its `feature/tier1-app` branch.
It is deliberately **not** copied into `docs/reference/kamatrails-django/`: this repository is public,
and the reference is private. Read it from a local checkout of that branch. Never deploy it, import from it
or edit it. The plan's "source of truth" paths (`bookings/services/*.py`, `bookings/tests/*.py`, …) are
relative to that checkout.

## Recon findings (Phase 0)

The plan's assumptions hold against `main`:

| Assumption | Found |
|---|---|
| RPC pattern (`is_admin()`-gated security definer, row locks) | `supabase/migrations/20260921120000_admin_cancel_and_refund.sql` |
| RLS shape for admin-managed tables | `20260815140000_leads_capture.sql`, `20260927120000_partner_logos.sql` |
| Execute-grant hygiene | `20261009120000_revoke_confirm_registration_public_grant.sql` |
| `public.is_admin()` | `supabase/migrations/00000000000000_baseline.sql` |
| Integration test glob picks up `test/black-canyon/*` | `vitest.integration.config.mts` (`test/**/*.integration.test.ts`) |
| CI already runs integration tests | `.github/workflows/ci.yml`, job "DB integration tests" (`npm run test:integration`). No workflow change needed. |
| Israel time zone helper | `src/lib/format/timezone.ts` (`ISRAEL_TIME_ZONE`) |
| Admin redesign (dashboard calendar, cancel/refund) | merged on `main` (`month-calendar.tsx`, `src/lib/admin/cancel-booking.ts`). The Black Canyon section is separate from it. |
| Name collisions | none: no `bc_` tables, no `black-canyon` routes |
| Django services match the plan's §7 rules | spot-checked `capacity.py`, `deadlines.py`, `debts.py`: they match. `test_services.py` has 24 tests to port. |

## Phases

| # | Phase | Status |
|---|---|---|
| 0 | Recon | ✅ |
| 1 | DB foundation (`bc_foundation` migration, RLS, audit, integration tests) | ✅ authored, **not applied to cloud** |
| 2 | Pure logic + ported unit tests | ✅ |
| 3 | RPCs + data layer | ✅ authored, **not applied to cloud** |
| 4 | Read-only UI | ✅ done |
| 5 | Write UI (new day, reservations, bookings list/new/edit/cancel, attendance) | ✅ done |
| 6 | Money & reservation detail (debts, payments, reservation detail, CSV export) | ✅ done, migration 3 **not applied to cloud** |
| 7 | Settings & privacy (business rules, absence reasons, anonymize dry-run) | ✅ done |

## Phase 1 — DB foundation

Migration `supabase/migrations/20261204120000_bc_foundation.sql` (additive; **not applied to the
cloud** — see the checklist):

- Tables `bc_tour_days`, `bc_tours`, `bc_authority_reservations`, `bc_authority_changes`,
  `bc_authority_payments`, `bc_absence_reasons`, `bc_bookings`, `bc_business_rules` (single row,
  `id = 1`), plus seed: the six absence reasons and the settings row.
- RLS on every table: admins select/insert/update via `public.is_admin()`; no policy for anyone
  else; **no delete anywhere** (policies absent *and* `DELETE`/`TRUNCATE` revoked). `anon` is
  revoked entirely.
- `bc_audit_log` (append-only; written only by the `bc_audit()` trigger, readable by admins).
  `row_id` is NULL for `bc_business_rules` (its key is the smallint `1`). Updates that change
  nothing but `updated_at` write no row.
- `bc_anonymize_old_bookings(p_dry_run)` — admin-only; no-op while retention is unset; scrubs
  contact details **and** the audit log copies.
- Tests: `test/black-canyon/*.integration.test.ts` (constraints, RLS/no-delete, audit, anonymize).

### Verification (phase 1)
The migration applies from scratch (`supabase db reset`) and its integration tests pass against a
local Supabase stack.

## Phase 2 — pure logic (`src/lib/admin/black-canyon/`)

No Supabase imports; plain objects in, plain values out. Money is summed in integer agorot.
Extra modules beyond the plan's list: `iso-dates.ts` (calendar-date arithmetic and "today in
Israel"), `validation.ts` (friendly Hebrew form messages; the DB stays the authority) and
`testing.ts` (test builders, the equivalent of Django's `conftest.py`).

Known, deliberate deviation: `fillPercent` uses `Math.round` (halves up), Django's `round()`
rounds halves to even — at most 1% on a progress bar.

### Django `test_services.py` → where each of the 24 tests lives

| Django test | Ported to |
|---|---|
| held_unpaid_booking_counts_as_committed, inquiry_does_not_count_as_committed, submitted_reservation_adds_no_seats, requested_cancel_change_keeps_seats, approved_reduce_change_lowers_seats, multiple_tours_counted_against_day_reservations | `capacity.test.ts` |
| supplement_adds_to_day_total | `capacity.test.ts` (sum); original-vs-supplement choice → phase 3 RPC |
| shortfall_flag_when_committed_exceeds_approved, deadline_near_flag_only_with_free_seats, cancellation_days_come_from_business_rules, awaiting_confirmation_flag | `attention.test.ts` |
| authority_cancellation_zeroes_seats | `attention.test.ts` (pure); the write → phase 3 RPC |
| attendance_summary | `attention.test.ts` (flag); recording → phase 3 RPC |
| partial_cancel_rejects_invalid_count, attendance_cannot_exceed_participants | `validation.test.ts`; DB enforcement → phase 3 RPC |
| open_debt_with_payments_and_refunds, reservation_without_amount_is_not_zero_debt, cancelled_reservation_with_payment_listed_for_refund_check, customer_debt_counts_only_active_bookings | `debts.test.ts` |
| phone_normalization, phone_display_and_search | `phones.test.ts` |
| partial_cancel_reduces_committed_only, full_cancel_frees_committed_seats, customer_price_prefilled_from_business_rules | phase 3 (DB write paths, integration tests) |

## Phase 3 — writes and data layer

Migration `supabase/migrations/20261204130000_bc_operations.sql` (additive; **not applied to the
cloud**). Every RPC is `security definer`, admin-gated, row-locking and returns the affected row;
`anon` cannot call them, and the internal helpers (`bc_require_admin`, `bc_lock_*`, …) are not
callable through the API at all.

| RPC | Notes |
|---|---|
| `bc_get_or_create_tour_day` | creates the day **and** its default tour; locks the day row |
| `bc_create_booking(jsonb)` | `original_participants` set once; price defaults from the rules; phone ≥ 9 digits |
| `bc_update_booking` | only keys present change; `participants` is refused; `day` moves the booking |
| `bc_partial_cancel` / `bc_full_cancel` | never touch INPA seats; full cancel is idempotent |
| `bc_record_attendance` | everyone came ⇒ reason and note cleared |
| `bc_add_reservation` | first of a day = `original`, later = `supplement` (race-safe); amount defaults from rules |
| `bc_confirm_reservation` / `bc_cancel_by_authority` | the latter is idempotent and keeps customer bookings |
| `bc_record_authority_payment` | amount > 0; direction is `kind` |
| `bc_add_change` / `bc_decide_change` | sign must match the kind; deciding twice is a no-op, flipping is refused |

TypeScript (`src/lib/admin/black-canyon/`): `operations.ts` (writes), `queries.ts` (reads that
return the exact shapes the pure logic takes), `rpc.ts`, `errors.ts`. The Supabase client is
**injected** into every function — a signed-in admin client in the app, never the service role.
`userMessage(error)` shows an RPC's Hebrew validation message and hides anything else.

Bugs the integration tests caught while writing this phase: `least()` ignores `NULL`, which would
have turned an unrecorded attendance into a recorded one on partial cancel; and a missing explicit
grant (phase 1) that only shows on newer Supabase stacks.

## Phase 4 — read-only UI (local demo)

Pages: `/admin/black-canyon` (home), `/calendar` (month grid, attention filter), `/day/[date]` (read-only day).
To see it with fictional data, **local only**:

```bash
supabase start
# apply demo data (refuses to run unless the guard setting is passed)
docker exec -i -e PGOPTIONS="-c bc.demo_seed_confirmed=local-only -c bc.demo_seed_reset=yes" \
  supabase_db_New_Kama_Trails psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/seed-black-canyon-demo.sql
# .env.local → local Supabase URL/anon key, then:
npm run dev   # sign in with a local user whose profiles.role = 'admin'
```

Never run the demo seed against Preview or production.
Also fixed: the admin shell put the mobile top bar beside the content (`layout.tsx`), which overflowed on phones.

## Phase 5 — write UI

Screens: `/day/new`, `/day/[date]/reservations/new`, `…/reservations/[id]/confirm`, `…/reservations/[id]/cancel`
(confirmation page, no JS dialog), `/bookings` (search by name or phone ≥ 3 digits, status filter, upcoming), `/bookings/new`
(live availability strip), `/bookings/[id]/edit`, `/bookings/[id]/cancel` (partial or full), and inline attendance on past days.

How it is built: form fields → `form-parsing.ts` (pure, Hebrew errors, unit-tested) → server action (`black-canyon/actions.ts`)
→ one RPC from `operations.ts` → redirect with a one-time notice banner. The database stays the authority; the parsing only
saves a round trip. Not in this phase: CSV export, debts, reservation detail (Phase 6), settings (Phase 7).

Tested: 37 form-parsing unit tests, 7 integration tests for the new reads, and a scripted browser run of the whole lifecycle
against a local DB (create day → reservation → booking → edit → partial/full cancel → confirm → authority cancel → attendance).

## Phase 6 — money & reservation detail

Screens: `/debts` (summary cards, per-booking table, refund-check panel, payment form), `/reservations/[id]`
(summary, edit reference / amount due / requested seats, payments, changes with approve/reject, add change),
and `/export/bookings` (CSV, same filters as the bookings list).

Security design (every action and route handler is its own HTTP endpoint, so the layout's admin check does not cover it):
- Each server action and route handler first calls `adminClientOrNull()` (`admin-client.ts` → `isSignedInAdmin`: `auth.getUser()`
  plus `profiles.role = 'admin'`), and fails closed. RLS and the `bc_require_admin()` gate in the RPCs remain the real backstop.
- Ids and dates from URLs and bound action arguments are validated (UUID / ISO date) before any DB call.
- CSV: cells starting with `= + - @`, tab or CR (also after leading whitespace) get a `'` prefix; UTF-8 BOM for Excel;
  `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, attachment filename. Anonymous → redirect to login, non-admin → 403.
- Notices and errors come from the URL as plain text, capped at 200 chars.
- Payments are limited to ₪1–₪1,000,000; change sign follows the change kind; nothing is ever deleted.

New migration `20261204140000_bc_settings_and_detail.sql`: `bc_absence_reasons.is_active`, a name-length CHECK, an audit trigger,
and the `bc_update_reservation` RPC (confirmed / authority-cancelled reservations keep their requested seats).

## Phase 7 — settings & privacy

`/settings`: business rules (cancellation days / cutoff time, warning days, prices, retention months), absence reasons (add, rename,
reorder, hide; never deleted, so old bookings keep their reason), and an anonymize **dry run** that only reports how many
bookings would lose their personal data. Executing the anonymization is intentionally not exposed in the UI.

Ops notes:
- Apply migrations in order in the Supabase SQL Editor (Preview first, then prod): `…120000_bc_foundation`, `…130000_bc_operations`, `…140000_bc_settings_and_detail`.
  Code that selects `is_active` errors until the third one is applied.
- The CSV contains personal data (names, phones); exports are not audit-logged.
- Tested: browser smoke in CI (`e2e/black-canyon.spec.ts`), unit tests for csv / form parsing / admin guard / filters, 206 DB integration tests (RLS, non-admin refusal, audit), and a scripted browser run
  (CSV neutralization, payments, detail edit + change approval, settings, anonymous 307, non-admin 403).

### Parity checklist (design §10.2)

Overview, year calendar, day view, reservations (new / confirm / cancel), bookings (search, new, edit, partial / full cancel),
attendance, debts, payments, reservation changes, CSV export, business rules, absence reasons, anonymize dry-run: all ported.
Known gaps are listed in `pre-launch-checklist.md`.
