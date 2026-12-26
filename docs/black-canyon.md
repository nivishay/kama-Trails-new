# Black Canyon (הנקיק השחור): admin section

Manages Black Canyon tour days, INPA (רשות הטבע והגנים) reservations, customer bookings and debts under
`/admin/black-canyon`. It is **additive**: its own `bc_*` tables, RPCs and routes; nothing in the regular
departures/bookings system changed. Rules, data model and open questions: [`black-canyon-admin-design.md`](black-canyon-admin-design.md).
Launch steps: [`pre-launch-checklist.md`](pre-launch-checklist.md).

It ports a private Django app. That reference is deliberately **not** copied here, because this repository is public.

## How it is built

Form → `form-parsing.ts` (pure, Hebrew errors) → server action → one RPC in `operations.ts` → redirect with a one-time notice.
The database is the authority; parsing only saves a round trip.

| Where | What |
|---|---|
| `src/lib/admin/black-canyon/` | Pure logic (capacity, attention, debts, parsing) and the data layer: `queries.ts`, `operations.ts`, `settings.ts`. Every function takes the Supabase client as an argument. |
| `src/app/admin/(dashboard)/black-canyon/` | Pages and server actions |
| `src/components/admin/black-canyon/` | Shared form and display components |
| `test/black-canyon/`, `e2e/black-canyon.spec.ts` | Database integration tests, browser smoke |

Every RPC is `security definer`, admin-gated and row-locking, and returns the affected row:

| RPC | Notes |
|---|---|
| `bc_get_or_create_tour_day` | creates the day **and** its default tour |
| `bc_create_booking` / `bc_update_booking` | price defaults from the rules; an update refuses `participants`, and `day` moves the booking |
| `bc_partial_cancel` / `bc_full_cancel` | never touch INPA seats; full cancel is idempotent |
| `bc_record_attendance` | everyone came ⇒ reason and note cleared |
| `bc_add_reservation` / `bc_update_reservation` | first of a day = `original`, later = `supplement`; a confirmed reservation keeps its requested seats |
| `bc_confirm_reservation` / `bc_cancel_by_authority` | cancelling is idempotent and keeps customer bookings |
| `bc_apply_inpa_email` / `bc_dismiss_inpa_email` | approve or put aside an email from the INPA; see [`inpa-email-setup.md`](inpa-email-setup.md) |
| `bc_record_authority_payment` | amount > 0; the direction is `kind` |
| `bc_add_change` / `bc_decide_change` | only on a confirmed reservation; deciding twice is a no-op, flipping is refused |

## Security

- Server actions and route handlers are HTTP endpoints of their own, so the layout's check does not cover them. Actions go
  through `runAsAdmin` / `saveAndRedirect` and route handlers call `adminClientOrNull()`; all fail closed. RLS and the RPCs'
  `bc_require_admin()` are the backstop.
- Admins can read and write, everyone else gets nothing, and **nobody can delete**. Every change is recorded in `bc_audit_log`.
- Notices travel in a one-time cookie, not in the URL, so customer names stay out of logs.
- CSV cells that a spreadsheet would run as a formula are neutralised; exports are `no-store`.
- The proxy and the layout read the session with `getClaims()`, which skips a network call when the Supabase project uses
  asymmetric JWT signing keys. A revoked session is therefore accepted until its token expires; losing the admin role takes
  effect immediately, because `is_admin()` reads it live.

## Keeping it fast

Click latency is the number of **sequential** Supabase round trips. Fetch independent data in one `Promise.all`, stream slow
extras in `<Suspense>`, and give each new route segment a `loading.tsx` (one covers only its direct children).

## Demo data (local only)

```bash
supabase start
docker exec -i -e PGOPTIONS="-c bc.demo_seed_confirmed=local-only -c bc.demo_seed_reset=yes" \
  supabase_db_New_Kama_Trails psql -U postgres -v ON_ERROR_STOP=1 -f - < supabase/seed-black-canyon-demo.sql
npm run dev   # .env.local → local Supabase; sign in with a user whose profiles.role = 'admin'
```

Never run the demo seed against Preview or production.
