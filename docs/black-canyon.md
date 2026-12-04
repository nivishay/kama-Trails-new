# Black Canyon (הנקיק השחור): admin section

> **Status:** Phase 0 (recon) done. Nothing is built yet. This page grows into the ops guide in Phase 7.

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
| 1 | DB foundation (`bc_foundation` migration, RLS, audit, integration tests) | ⏳ next |
| 2 | Pure logic + ported unit tests | — |
| 3 | RPCs + data layer | — |
| 4 | Read-only UI | — |
| 5 | Write UI | — |
| 6 | Money & reservation detail | — |
| 7 | Settings & privacy | — |
