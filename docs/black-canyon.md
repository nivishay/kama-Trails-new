# Black Canyon (הנקיק השחור): admin section

> **Status:** Phases 0–1 done (recon, DB foundation). No UI yet. This page grows into the ops guide in Phase 7.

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
| 2 | Pure logic + ported unit tests | ⏳ next |
| 3 | RPCs + data layer | — |
| 4 | Read-only UI | — |
| 5 | Write UI | — |
| 6 | Money & reservation detail | — |
| 7 | Settings & privacy | — |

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

### Verification so far
The migration applies cleanly and its constraints, RLS, no-delete rule, audit trigger and
anonymization were smoke-checked in SQL on a scratch Postgres 16 with stubbed Supabase roles.
The TypeScript integration tests type-check and lint clean but have **not been executed** (they need
a local Supabase stack, which needs Docker); CI runs them.
