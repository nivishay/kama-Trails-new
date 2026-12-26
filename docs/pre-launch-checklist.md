# Kama Trails — Pre-Launch Checklist

Living checklist of everything that must be verified or done **before shipping the
real website** (public launch on `https://kamatrails.co.il`). See
[CLAUDE.md](../CLAUDE.md) for coding rules and [DECISIONS.md](../DECISIONS.md) for
locked decisions.

**How to use this file (rule for every agent):** whenever you defer something to
launch — a temporary shortcut, a `// TODO before ship`, a setting that's fine for
dev but wrong for production, a manual step, or a check that only matters live —
**add a line here** in the right section. Link the commit/PR and the file:line it
lives in. Nothing that blocks a real launch should live only in someone's memory or
a code comment. Tick items with `[x]` as they're done; don't delete them (the
history is the audit trail).

Status legend: `[ ]` open · `[x]` done · `[~]` in progress / partial.

---

## Booking & reservations correctness

- [~] **Add `revalidatePath("/trails")` + `revalidatePath("/trails/[slug]")` on
  booking events** when booking goes live. The catalog is ISR-cached with
  `revalidate = 60` (see `src/app/trails/page.tsx`, `src/app/trails/[slug]/page.tsx`),
  so without on-demand revalidation a filled/cancelled departure can look stale for
  up to 60s. Overbooking is already impossible (the reservation path re-checks the DB
  at booking time) — this is a freshness/UX item, not a safety one.
  _Deferred in PR: ISR caching for the trails catalog._
  - _2026-12-08: the **admin-edit** side of this is now done. The homepage (`src/app/page.tsx`)
    was fully static (no `revalidate`) and `revalidateTrail` only busted `/trails` +
    `/trails/[slug]`, so an admin price edit never reached the homepage's featured cards (Stav
    reported a stuck ₪330). Fixed: homepage is now ISR (`revalidate = 60`), trail edits also
    `revalidatePath("/")`, and `departures/actions.ts` now calls a `revalidatePublicCatalog()`
    helper (`/`, `/trails`, `/trails/[slug]`) on create/update/status-toggle/cancel. Verified:
    `/` now has `initialRevalidateSeconds = 60` in the prerender manifest; build/tsc/lint clean._
  - _Still open: revalidation on **customer booking-confirm** events (the webhook/confirm path in
    `record_payment_and_confirm` → availability/free-spots freshness), which the admin-edit fix
    does not cover._
- [x] Fix the hardcoded `15 minutes` hold in `book_trip` to the `HOLD_MINUTES` constant
  (`= Cardcom session + buffer`, strictly greater — DECISIONS #44). _Done: `book_trip` now
  uses `HOLD_MINUTES = 40` (migration `20260813120000_cardcom_payment_confirm.sql`)._ The
  **value 40 is provisional** — still gated on confirming Cardcom's real session timeout (see
  the "Confirm Cardcom's hosted-page session timeout" item below); adjust the constant there.
- [~] Verify the seat-hold expiry (`HOLD_MINUTES`, DECISIONS #44) actually releases holds and
  frees capacity in production (cron scheduled and running). _Built (#61): `expire_stale_holds()`
  flips lapsed `held` → `expired`, scheduled every minute via **pg_cron**
  (`20260906120000_expire_stale_holds.sql`). The pre-payment guards (`attach_payment_session`,
  `sign_booking_consents`) also reject a lapsed hold so it can't be paid in the race window. Still
  to verify **live**: that `pg_cron` is enabled on the cloud DB and the `expire-stale-holds` job
  is actually firing (`select * from cron.job;` / `cron.job_run_details`)._
- [x] **Apply `20260906120000_expire_stale_holds.sql` to the cloud DBs** (Preview
  `kama_trails_preview`, then main `kama_trails`) via MCP before deploy, and **confirm `pg_cron`
  installs there** — the migration's schedule step is wrapped in a `do … exception` block so it
  no-ops where `pg_cron` can't load, which means a silent no-schedule is possible; verify the job
  exists after applying (#61). _Done: applied to both cloud DBs; `pg_cron` installed and the
  `expire-stale-holds` job is scheduled (`* * * * *`) on both. Still to observe live: the job
  actually firing (`cron.job_run_details`) once real bookings exist._
- [ ] End-to-end test a real payment against the **live** Cardcom terminal (not the
  sandbox terminal `1000`) before opening booking to the public.
- [x] **Apply `20260921130000_close_past_departures.sql` to the cloud DBs.** Flips past `open`
  departures to `closed` (daily pg_cron + one-time backfill), so trips that already ran stop
  reading as open. _Applied to **both** Preview `kama_trails_preview` and main `kama_trails`
  (backfilled — 16 past departures closed in prod; `close-past-departures` job scheduled
  `5 0 * * *`, pg_cron confirmed on both)._

## Admin manage-actions, private trips & pay-links (DECISIONS #51/#53, issues #24/#32)

- [ ] **Apply the two new migrations to the cloud DBs** (Preview `kama_trails_preview`, then
  main `kama_trails`) via MCP before deploy — authored locally only this session (agent was
  told author-files-only): `20260905120000_departure_registration_deadline.sql` and
  `20260905140000_admin_private_trip_bookings.sql`.
- [ ] **Revisit the 7-day admin pay-link hold window** (`c_admin_hold_days` in
  `20260905140000_admin_private_trip_bookings.sql`). Admin-created bookings hold the seat for 7
  days so the pay-link stays valid; the seat auto-releases only on hold-timeout (#58). Confirm 7
  days is the right pay-window for private trips / late adds, and that a lapsed pay-link's seat
  release is acceptable (no notification is sent on expiry in v1).
- [ ] **Verify private (unlisted) departures never leak into the public catalog** — excluded by
  `is_private` in `list_availability`; confirm they also stay out of any sitemap/SEO surface at
  cutover, while still linking to the trail's public page (DECISIONS #51).
- [ ] **Registration-deadline default = departure start time**, computed in Asia/Jerusalem
  (`departure_effective_close`); when `departure_time` is absent/unparseable it falls back to end
  of the departure day. Confirm this matches Stav's expectation before launch (DECISIONS #53).

## Admin trail editor & image uploads (`/admin/trails`)

- [ ] **Apply `20261010130000_trip_photos_admin_write.sql` to the Preview cloud DB
  (`kama_trails_preview`).** It adds admin INSERT/UPDATE/DELETE RLS policies on the
  `trip_photos` storage bucket so the trail editor's image uploader works (public
  read already existed; `public.is_admin()` gates writes). _Applied this session to
  **main `kama_trails`** via MCP; Preview still needs it or uploads will 403 there._
- [ ] **Orphaned storage files are not cleaned up.** Removing a hero/gallery image in
  the editor, replacing the hero, or deleting a trail only drops the DB reference —
  the underlying object stays in the `trip_photos` bucket
  (`src/app/admin/(dashboard)/trails/trail-image-fields.tsx`, `deleteTrail` in
  `actions.ts`). Harmless (public-read only, small files) but will accumulate; add a
  cleanup pass (or delete-on-remove) if storage bloat matters before/after launch.

## ~~Tokenization payment model (ADR 0004 / DECISIONS #46–#52)~~ — SUPERSEDED (2026-08-19)

> **Superseded by DECISIONS #58 — reverted to pay-immediately at checkout.** The tokenize-then-charge-later
> model (ADR 0004) is no longer in effect, so the items that were here — scheduled D−14 Charge job,
> failed-charge retry/pay-link/2-day auto-release, tokenize-only registration + receipt-on-charge, the
> tokenize-capability terminal check, and the D−21 pre-charge under-min escalation — **no longer apply** and
> are dropped. Payment is collected in full at checkout again (see the **Cardcom payment provider** section
> below). One item survives (refunds still happen), moved here:

- [ ] **Confirm the Cardcom refund/זיכוי fee** (e.g. ~10₪) and, if any, disclose it in the customer
  cancellation message. Refunds are **admin-manual, calendar-tiered** (DECISIONS #13; refund model is #58,
  not charge-state).

### Admin cancel/refund flow (DECISIONS #13/#15/#53) — built this session

- [x] **Apply `20260921120000_admin_cancel_and_refund.sql` to the cloud DBs** (adds the
  `admin_cancel_booking` RPC). _Applied to **both** Preview `kama_trails_preview` and main
  `kama_trails` (verified: RPC present, security-definer, admin-only guard fires)._
- [ ] **Set `CARDCOM_API_PASSWORD` in Vercel prod env.** The refund endpoint
  (`Transactions/RefundByTransactionId`) authenticates with ApiName + ApiPassword — unlike checkout.
  `CardcomProvider.refund` throws loudly if it's missing, so a cancel-with-refund will fail until it's
  set (`src/lib/payments/cardcom/env.ts`, `cardcom-provider.ts`).
- [ ] **Verify the refund response's transaction-id field against the live Cardcom terminal.** The
  public v11 swagger doesn't pin `RefundByTransactionIdResp`'s field name; `refund()` reads
  `NewTranzactionId ?? TranzactionId` (`src/lib/payments/cardcom/wire-types.ts`). Confirm the real
  field so the refund's `provider_ref` is recorded, and adjust if Cardcom uses another name.
- [ ] **End-to-end sandbox refund** once a preview with real sandbox creds exists: cancel a paid
  booking and confirm Cardcom returns the money + a `kind='refund'` row lands in `payments`.
  - _2026-10-10 (live test): the webhook→confirm loop now works end-to-end (fixed by setting
    `NEXT_PUBLIC_SITE_URL` explicitly so Cardcom's `WebHookUrl`/`SuccessRedirectUrl` land on the
    same deployment+DB the customer booked on — previously it fell back to the prod alias on
    preview, `src/lib/site-url.ts:36`). **But the cancel-with-refund failed on sandbox terminal
    `1000` with `ResponseCode 671 "אין הרשאת API לביצוע ביטול עסקה"`** — the `cardtest26` sandbox
    key is charge-only and has no refund/cancel API permission. This is a **sandbox limitation, not
    a code bug** (the request authenticated and reached Cardcom; `CARDCOM_API_PASSWORD` is set).
    Refunds can therefore **only** be verified on terminal `198493`, whose key is documented to
    carry זיכוי/ביטול permission (see the credential item under "Cardcom payment provider"). **Before
    launch: run a real book→confirm→cancel-with-refund on `198493` in test mode and confirm a
    `kind='refund'` row lands + money returns.** If 671 recurs on 198493, Cardcom must enable the
    refund/cancel API permission for Kama's API user._
  - _2026-11-14 (live `198493` test): **Payment end-to-end VERIFIED** — a real ₪1 charge on the live
    terminal confirmed the full chain (book → Cardcom → webhook `GetLpResult` pull-verify → `confirmed`
    → `payments` row `succeeded`, provider_ref `270117633`). **But the cancel-with-refund was DECLINED
    by the card company: `ResponseCode 60000004` "העסקה קיבלה סירוב מחברת האשראי".** The API
    authenticated (no 671 this time — `CARDCOM_API_PASSWORD` works on 198493), so this is NOT a
    permission/code bug — the card network refused the **credit (זיכוי)**. Near-certain cause: a
    **same-day/unsettled** transaction must be **voided (ביטול עסקה)**, not credited; a credit only
    clears after batch settlement. **Launch implications:** (1) for a same-day admin cancel the refund
    path should attempt a **void** (or retry the credit post-settlement) rather than fail; evaluate a
    `Transactions/CancelTransaction`-style call for unsettled charges. (2) The two-phase flow leaves the
    booking **cancelled-but-unrefunded** on decline (by design, loud error) — the admin must then void
    the charge in the Cardcom dashboard by hand. Test ₪1 tx `270117633` still needs a manual void to
    return the money._
  - _2026-11-14: **Receipt/document not captured** — the confirming `payments` row has
    `document_number`/`document_url` = null, so `GetLpResult` returned no `DocumentInfo` (#36). Confirm
    whether a חשבונית מס/קבלה email actually reached the customer; if not, terminal `198493` likely
    needs the **documents/invoicing module enabled** (DECISIONS #36 dependency). Also note `cardtest26`
    (terminal 1000) is now **blocked by Cardcom — `ResponseCode 605`**, so the public sandbox is
    unusable; Kama testing must use `198493` (test mode for no-charge)._
- [ ] **Partial-cancel (design 2c) deferred** — dropping *some* participants from a booking is not in
  the decided action set (#53); revisit only if Stav needs it. Tracked in `docs/admin-redesign-plan.md`.

## Checkout consents & signed waiver (DECISIONS #59) — legal

- [ ] **Finalize the signed-waiver text** including an explicit **ייפוי-כוח clause** — the booker
  declares authority to accept the waiver on behalf of **all** Participants (Participant is a count in
  v1, #27). Have **Ran legal-review** it, then set the initial `WAIVER_VERSION`.
- [ ] **Never mutate a released `POLICY_VERSION` / `WAIVER_VERSION` text in place — only bump the
  constant.** A stored version ref (`policy_version` / `waiver_version` on the booking) must always
  resolve to the exact text the customer signed; editing frozen text silently makes the stored ref
  lie (DECISIONS #59, extends #31).

## Marketing consent & customer data (DECISIONS #55–#56) — legal

- [ ] **Imported customers default opted-OUT** and are excluded from the Newsletter audience; only
  explicit opt-in is marketable (Israeli anti-spam / חוק הספאם). Have Ran legal-review the opt-in
  flow + copy before any marketing send.
- [ ] **⚠️ Checkout marketing box is now PRE-TICKED** (Stav's request, 2026-11-14) — reverses the
  "unticked by default" decision (#56/#59). The booker can untick it, and the `(לא חובה)` label was
  removed (`src/app/checkout/checkout-form.tsx`, `src/app/checkout/pay/[token]/pay-form.tsx`). A
  pre-ticked marketing consent is legally risky under חוק הספאם — **Ran must confirm this is
  acceptable before any marketing send**, or revert to unticked (`defaultChecked` removal).
- [ ] **Newsletter tool syncs consent both ways** — export only opted-in; an unsubscribe in the tool
  writes back opt-out (#55/#57).

## Cookie consent & accessibility widget (feat/accessibility-cookie-widgets)

- [x] **Gate tracking scripts on cookie consent.** _Done (2026-12-08): tracking is now
  opt-in / blocking. `src/lib/analytics/consent.ts` is the single source of truth for the
  `localStorage["kama-cookie-consent"]` choice + a same-tab change event; the banner
  (`cookie-consent.tsx`) writes via `writeConsent`, and `GoogleTagManager`
  (`src/components/analytics/google-tag-manager.tsx`) injects GTM **only** when the stored
  value is `accepted` — "הכרחי בלבד" and "no choice yet" load nothing. Verified: `GTM-N3C4822`
  appears 0× in the prerendered static HTML (client-injected post-consent only)._
- [ ] **Legal review of accessibility compliance (IS 5568 / תקנות נגישות).** The
  self-built toolbar (`src/components/accessibility/accessibility-widget.tsx`:
  font-size, invert, grayscale, highlight-links, readable-font) plus the existing
  `/accessibility` statement should be reviewed to confirm it meets the required
  standard before cutover — or swap in a certified widget if legal needs one.

## ~~WhatsApp / automations (DECISIONS #57)~~ — DROPPED (2026-12-04)

> **Scratched by the client (2026-12-04):** WhatsApp / Meta automations are no longer in
> scope for launch. Transactional WhatsApp templates + sender-number/API approval are not
> required for the domain cutover. (The leads-capture WhatsApp auto-reply items under
> "Leads capture & WhatsApp" are likewise not launch-blocking — revisit only if re-scoped.)

## Cardcom payment provider (DECISIONS #34–#40)

- [ ] **Swap sandbox → production Cardcom credentials** in Vercel env: real terminal
  number + API user/password (replacing test terminal `1000`). Never commit; verify not in
  the client bundle.
  - _2026-10-09: live creds identified + verified authenticating via `LowProfile/Create`
    (`ResponseCode 0`) from local `.env` — the **"חיבור ל-kama trail site"** API key
    (permissions חיוב/זיכוי/ביטול) on **terminal `198493`**. `CARDCOM_API_NAME` **must include
    the `SK-` prefix** (copying it without the prefix / truncated → `603`); terminal `1000` is
    unusable with this key (`614`)._
  - _Still to confirm: the Vercel **prod + preview** `CARDCOM_API_NAME` carries the `SK-`
    prefix and `CARDCOM_TERMINAL_NUMBER=198493` (Vercel hides `secret`-visibility values, so
    they can't be read back — verify by re-entering from the known-good local `.env`, or via a
    preview deploy)._
- [ ] **Confirm the auto-issued Cardcom document is a legal חשבונית מס/קבלה** (Cardcom told the
  client receipts are automatic — verify it's the tax document, not just a payment-confirmation
  email), carries business name + VAT details, and is addressed + emailed to the customer
  (DECISIONS #36). Confirm the `LowProfile/Create` call passes customer name/email + line
  description so the document is addressed correctly. If it's not a valid tax document, fall back
  to Green Invoice/iCount. _Built: `createCheckout` passes a `Document` block with
  `DocumentTypeToCreate: "TaxInvoiceAndReceipt"` + customer name/email + line description._
- [ ] **Confirm the `Document` block does not double-issue** a receipt: if Stav's terminal is
  configured to auto-issue a document per charge AND we pass `DocumentTypeToCreate`, the customer
  could get two documents. Verify against the live terminal; if it auto-issues, drop the explicit
  `DocumentTypeToCreate` (keep name/email so it's still addressed) — `src/lib/payments/cardcom/cardcom-provider.ts` (DECISIONS #36).
- [ ] **Bump `POLICY_VERSION`** (the cancellation-policy version constant in `book_trip`, formerly
  `TERMS_VERSION`/`c_terms_version = '2026-08-13'`; renamed by the #59 policy/waiver split) if the
  cancellation-policy (#13) text changes before launch — it stamps which policy version each customer
  agreed to (DECISIONS #31/#59).
- [ ] **Confirm Cardcom's hosted-page session timeout** and set the seat-hold length to
  `session + buffer` (DECISIONS #32/#39; the ~30 min default is a guess until confirmed).
- [ ] **Set `NEXT_PUBLIC_SITE_URL`** to the live origin (`https://kamatrails.co.il`) in Vercel —
  the checkout builds the Cardcom `SuccessRedirectUrl`/`FailedRedirectUrl`/`WebHookUrl` and the admin
  pay-links from it (`src/lib/site-url.ts`). Defaults to `http://localhost:3000` in dev.
  - _2026-10-09 (QA sweep): `getSiteUrl()` was hardened so it can **no longer silently emit a
    localhost URL on a deployed environment** — if `NEXT_PUBLIC_SITE_URL` is unset/localhost it falls
    back to Vercel's own origin (`VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL`) and throws if even that
    is absent. This was the root cause of the "private-trip pay-link doesn't work" bug (the copied
    link was `http://localhost:3000/...`). Setting the var is still required for the canonical origin
    and the `kamatrails.co.il` cutover, but the link + webhook no longer break when it's merely unset._
- [ ] **`WebHookUrl` reachable in production** (public Vercel URL) and
  `SuccessRedirectUrl`/`FailedRedirectUrl` point at the live domain. The webhook —
  verified via `GetLpResult` — is the only thing that confirms a booking (DECISIONS #37).
- [x] **Create the `/cancellation-policy` page** with the real #13 fee-tier content — the
  checkout consent (`src/app/checkout/checkout-form.tsx`) links "מדיניות הביטולים" to it; the
  route did not exist (DECISIONS #31). Stale policy blurb in
  `src/components/catalog/departure-list.tsx` now links to the page.
  - _2026-10-09 (QA sweep, live-confirmed): `GET /cancellation-policy` returned **404** on
    production — a customer was forced to accept a policy they could not open. Launch-blocking._
  - _2026-10-10: page added (`src/app/cancellation-policy/page.tsx` rendering
    `src/content/legal/cancellation-policy.md`, same pattern as `/privacy`). Returns **200**._
  - _2026-11-14 (UPDATED): replaced with the client's real **"מדיניות השתתפות, תשלום וביטול"**
    document (full 11-section text) and switched the refund model from fixed ₪-per-participant fees
    to **percentages**: ≥5 days → full refund minus **10%** registration fee; 72h–5 days → **50%**
    refund; under 72h → **no refund**; company/departure cancel → **full refund** (#58). Transcribed
    from a screenshot (Stav's doc), so **two things still need the client's confirmation before
    launch:** (a) the exact percentages + day boundaries, and (b) **§10 company-cancel** — the source
    doc's §10 ends with a conflicting "full refund **minus 10%**" line; we implemented **full refund**
    (matches #58 + §10's opening). Confirm whether a company cancellation should keep the 10% fee._
  - **⚠️ REFUND AMOUNT correctness — guarded.** The published percentages on the page MUST match the
    constants in `computeCancellationCharge` (`src/lib/admin/cancellation.ts` →
    `REGISTRATION_FEE_PERCENT`, `PARTIAL_REFUND_FEE_PERCENT`), which drive `refundAmount = paid − fee`
    on an admin cancel (`src/lib/admin/cancel-booking.ts` → `admin_record_refund`).
    `src/content/legal/cancellation-policy.test.ts` asserts the page copy quotes the same percentages,
    so the two cannot silently diverge. **If the client revises the numbers, change the constants (not
    just the markdown) and bump `POLICY_VERSION` — see the item below.**
  - **⚠️ `POLICY_VERSION` bump still owed.** The text changed but `POLICY_VERSION`
    (`src/lib/consents/waiver.ts`) and the DB `c_policy_version` constant in `book_trip` +
    `admin_book_private_trip` were **not** bumped — the text is still pre-legal-review and bumping
    only the app side would break the app↔DB invariant. At launch, with the final Ran-reviewed text,
    bump **both** together (app constant + a new `book_trip` migration) so stored `policy_version`
    refs resolve to the exact text each customer agreed to.
- [ ] **End-to-end payment test** once `NEXT_PUBLIC_SITE_URL` is a public URL: the webhook
  can't reach `localhost`, so the checkout→webhook→confirmed loop is only fully exercisable
  against a deployed preview.
  - _2026-10-09 (RESOLVED): Cardcom's **public** test terminal works for no-charge flow testing —
    `CARDCOM_TERMINAL_NUMBER=1000`, `CARDCOM_API_NAME=cardtest26`, `CARDCOM_API_PASSWORD=cardcom26`
    (from support article 360002688814). Verified live against `/api/v11/LowProfile/Create`
    (`ResponseCode 0`). Test card `4580280000000008`, exp `12/30`, CVV `123`; amounts under ₪5000
    simulate success, over ₪5000 simulate failure. These are now the ACTIVE creds in local `.env`
    (live 198493 creds commented out there). Earlier `614`/`603` failures were from using Kama's own
    keys on 1000 / stale emailed creds — not needed anymore. **Prod must still swap back to the live
    198493 terminal** (Vercel env — see the credential-swap item above)._
- [ ] Verify webhook **idempotency** under Cardcom retries in production (the
  `UNIQUE(provider, provider_ref)` on `payments` must make a retry a no-op, DECISIONS #38).
- [x] **Review the verbose Cardcom response logging before launch.** _Done: only the response code and description are logged._ `CardcomProvider.post`
  logs every Cardcom response (`console.info("[cardcom] … response", data)`,
  `src/lib/payments/cardcom/cardcom-provider.ts`) to diagnose the checkout/charge path. The
  `GetLpResult` / receipt blocks can carry **customer PII**, so gate it to non-production (or
  redact to `ResponseCode`/`Description` only) before going live — the rest of the payments code
  deliberately logs booking-id-only (`[cardcom-webhook]`). Added as a temporary debugging aid.
- [ ] **`PAYMENT_PROVIDER=fake` must be unset (and inert) in production.** The CI flow test
  uses a `FakePaymentProvider` that confirms bookings without a real charge (ADR 0003); it is
  hard-blocked on production deployments (`VERCEL_ENV === "production"` in
  `isFakePaymentProviderEnabled`, `src/lib/payments/index.ts`), but still confirm the Vercel prod env
  has no `PAYMENT_PROVIDER=fake` set at all — defence in depth.
- [ ] **Arm the Lane 2 sandbox e2e** (`.github/workflows/*` — real Cardcom sandbox against a
  deployed public preview) once a preview deployment with a reachable `WebHookUrl` exists: add
  the `schedule:` cron and the sandbox creds as CI secrets. It ships as a manual
  `workflow_dispatch` job until then (ADR 0003; pairs with the "End-to-end sandbox payment"
  item above).

## Leads capture & WhatsApp (DECISIONS #46–#51)

- [ ] **Replace the dev/personal WhatsApp token with a business-owned System-User token** before launch.
  Building/testing may use a token Niv generates via his Full access on the WhatsApp asset, but **Niv's
  portfolio access expires 9 Nov 2026** — if prod creds are tied to his membership, the auto-reply silently
  dies that day. Create a **System User** (portfolio-admin action — likely Stav) with
  `whatsapp_business_messaging` + `whatsapp_business_management`, assigned to the "שבילי קמה" WhatsApp
  account, and use that permanent token in prod env (DECISIONS #49).
- [ ] **Get the auto-reply message template approved by Meta** — the long pole (approval has lead time);
  no automated WhatsApp can send without it. Author the Hebrew copy and submit early (DECISIONS #50).
- [ ] **Set production secrets in Vercel env (never committed):** WhatsApp Cloud API token + Phone number ID,
  Cloudflare Turnstile site+secret keys, Upstash Redis URL+token (DECISIONS #50/#51). Verify none reach the
  client bundle.
- [ ] **Verify capture-always / send-best-effort in production:** a failed/blocked WhatsApp send (invalid
  number, API error, quota) must still leave the lead in the inbox — never a lost lead (DECISIONS #50).
- [ ] **Confirm the form's WhatsApp opt-in consent line** is present and its wording is final (DECISIONS #50).

## SEO & domain cutover (FINAL phase — see DECISIONS #3, #28)

- [x] URL structure mirrors the old site or a 1:1 redirect map is in place
  (`meetings_docs/scrape_old.txt`) — no lost link equity on cutover.
  _Done (2026-12-04): full old→new 301/308 map in `next.config.ts` (`OLD_URL_REDIRECTS`),
  covering all 15 trail pages + the marketing/info/taxonomy pages. Hebrew sources are
  `encodeURI`-encoded so they match Next's encoded pathname; verified live against a
  production build (`next start`) — e.g. `/אודות/` and `/מצוק-דלתון/` resolve 308→200 at
  `/about` and `/trails/mitzpe-dalton`. **Note:** the old site served a single combined
  policy page `/עמוד-מדיניות/` (→ `/privacy`); there is **no** old `/מדיניות-פרטיות/` or
  `/נגישות/` URL to redirect (those are new routes), so the earlier assumption here was
  corrected against the actual scrape._
  - [x] Redirect the old combined policy slug to the new legal route:
    `/עמוד-מדיניות/` → `/privacy` (the cookie banner's "לקריאה" link). No old
    `/נגישות/` existed — `/accessibility` is a new page, nothing to redirect.
  - [x] **Redirect every old trail URL to its new `/trails/<slug>` route.** All 15
    old-site trails now exist as `trails` rows (migration
    `supabase/migrations/20261010120000_seed_remaining_old_site_trails.sql`); the
    new ASCII slugs differ from the old Hebrew URLs, so each needs a 1:1 redirect
    _(all 15 now in `OLD_URL_REDIRECTS`, verified)_:
    - `/מצוק-דלתון/` → `/trails/mitzpe-dalton`
    - `/מערת-קשת/` → `/trails/keshet-cave`
    - `/סנפלינג-וטיפוס-במחצבות-קדומים/` → `/trails/kedumim-quarry`
    - `/נחל-רחף/` → `/trails/nahal-rachaf`
    - `/נחל-קומראן/` → `/trails/nahal-qumran`
    - `/נחל-טור/` → `/trails/nahal-tur`
    - `/סנפלינג-טיפוס-וויה-פרטה-ברכס-רמים/` → `/trails/via-ferrata-ramim`
    - `/ויה-פרטה-רביד-שבילי-קמה/` → `/trails/via-ferrata-ravid`
    - `/טיול-סנפלינג-רטוב-בנחל-גילבון-גלישת-צו/` → `/trails/nahal-gilbon`
    - `/נחל-תמרים-סנפלינג-בדרום/` → `/trails/nahal-tmarim`
    - `/מצוק-נחל-משאש/` → `/trails/mishash-cliff`
    - `/סנפלינג-במצוק-גפת-בגלבוע/` → `/trails/gefet-cliff-gilboa`
    - `/מצוק-שילת/` → `/trails/shilat-cliff`
    - `/סנפלינג-במצוק-זנוח-טיפוס/` → `/trails/zanoah-cliff`
    - `/טיול-סנפלינג-רטוב-בנקיק-השחור-זויתן-2/` → `/trails/nakik-shachor`
  - [ ] **Replace the 10 new trails' placeholder price (`180`) with the real price**
    per trail before launch (set in the admin "מסלולים" editor, `/admin/trails`).
    The booking charge comes from each departure's own price, but the catalog
    default should still be correct.
- [x] `sitemap.xml` + `robots.txt` generated and correct. _Done (2026-12-04):
  `src/app/sitemap.ts` (static marketing/legal routes + every trail slug from
  `getTrails()`) and `src/app/robots.ts` (allow all, disallow `/admin` `/checkout`
  `/api`, points at the sitemap + sets `host`). Both build as `○ Static` and serve
  correctly. URLs resolve from `getSiteUrl()`, so they emit the live origin once
  `NEXT_PUBLIC_SITE_URL=https://kamatrails.co.il` is set in prod (today they show the
  configured dev origin — expected)._
- [x] Per-page metadata (title/description) and canonical URLs on every public route.
  _Done (2026-12-04): `metadataBase` + default OG added in `src/app/layout.tsx` (from
  `getSiteUrl()`); per-page `alternates.canonical` on `/`, `/trails`, `/trails/[slug]`,
  `/about`, `/testimonials`, `/rope-park`, `/course`, `/contact`, `/privacy`,
  `/accessibility`, `/cancellation-policy`. The root canonical was deliberately NOT set
  (it would be inherited by all children → every page canonical-ing to `/`)._
- [x] **JSON-LD structured data** (parity with the old Yoast schema + better).
  _Done (2026-12-08): `src/lib/seo/structured-data.ts` + `<JsonLd>` render Organization +
  WebSite sitewide (`layout.tsx`) and per-trail Product+Offer (starting price) + BreadcrumbList
  (`trails/[slug]/page.tsx`). Verified present in prerendered HTML. The old site had only basic
  Yoast WebPage schema; this adds entity + price data. Trail is modelled as Product+Offer for
  the price rich result — revisit as TouristTrip/Event per departure if an SEO review prefers._
- [ ] Trail images have alt text (`trail_images` + alt, DECISIONS #28).
- [~] **Conversion / analytics tracking tags** (flagged 2026-12-04; code built 2026-12-08).
  _Audited the LIVE site 2026-12-08: it loads exactly **GTM `GTM-N3C4822`** + **Google Ads
  conversion `AW-10815899598`** (via gtag). **No GA4 `G-`, no Meta Pixel `fbq`** in the page
  source (the `privacy.md` Meta-Pixel text is legacy/inaccurate — there is no pixel)._
  _Built (2026-12-08): the same `GTM-N3C4822` container now loads in the app, consent-gated
  (`GoogleTagManager` + `src/lib/analytics/gtm.ts`), and `/checkout/success` pushes a
  `booking_confirmed` dataLayer event (transaction_id = access token, value, currency ILS)
  for the Ads conversion — see `booking-status-poller.tsx`._
  - _2026-12-15: audited Stav's actual Google Ads conversion actions (screenshot). Five exist;
    **three are website-driven and all GA4-sourced**: `(web) click tel`, `(web) WhatsApp`,
    `(web) lead form` (the other two — Calls-from-ads, Android-installs — are not website
    events). **Wired the code side for all three**: `tel_click` (public phone links),
    `whatsapp_click` (float + social icon), `lead_form_submit` (contact-form success), each
    consent-gated via `src/components/analytics/conversion-link.tsx` + `pushConversionEvent`
    (`src/lib/analytics/gtm.ts`). 6 new tests; build/tsc/lint/162 tests clean. Full GTM mapping
    for Stav is in `docs/go-live-runbook.md` §G._
  - [ ] **In GTM (needs Stav's login):** confirm a GA4 config/Google tag fires in the container
    (dependency for the GA4-sourced conversions 3–5), then create a Custom-Event trigger + GA4
    event tag for each of the 4 dataLayer events (`booking_confirmed`, `tel_click`,
    `whatsapp_click`, `lead_form_submit`). ⚠️ **No paid-booking conversion exists in the account**
    — recommend Stav create one for `booking_confirmed` (the booking is the most valuable signal
    and is already wired in code with no receiver). See `docs/go-live-runbook.md` §G.
  - [ ] Update `src/content/legal/privacy.md` to match reality (GTM + Google Ads; drop the
    stale Meta-Pixel / GA claims) before launch.
- [ ] **Custom 404 page** in Hebrew RTL. _Done (2026-12-04): `src/app/not-found.tsx`
  (noindex, links back to home + catalogue); builds as `○ Static /_not-found`._
- [ ] Redirects verified for every old URL before DNS cutover to `kamatrails.co.il`.
  _Core map verified against a local production build (2026-12-04); re-verify on the
  live deployment after DNS cutover._

## Performance

- [x] Confirm all public routes are static/ISR (not `ƒ` dynamic) in `next build`
  output — dynamic renders on public pages are almost always a caching bug.
  _Verified (2026-12-04): `/`, `/about`, `/accessibility`, `/cancellation-policy`,
  `/contact`, `/course`, `/privacy`, `/rope-park`, `/testimonials`, `/robots.txt`,
  `/sitemap.xml` all build `○ Static`; `/trails` is ISR (1m), `/trails/[slug]` SSG.
  Only `/admin/*`, `/checkout/*`, `/api/*` are `ƒ` dynamic — correct (private, and
  disallowed in robots.txt). Re-check after any public-page change._
- [ ] Review `next.config.ts` `images.deviceSizes` — defaults generate variants up to
  3840px for source images that are ~768px wide (wasted bytes). Cap to sensible sizes.

## Security & data

- [x] RLS reviewed on every table; anon key can only read what's intended and write nothing it
  shouldn't. _Verified against prod (`kama_trails`) 2026-11-14: anon reads on payments/bookings/
  customers/leads/profiles all return `[]`; anon INSERT/UPDATE on trails/departures/bookings/payments
  blocked by the `is_admin()` RLS write policies (proven with a no-op real-row UPDATE returning `[]`);
  the confirm path (`record_payment_and_confirm`, `confirm_registration`) and admin RPCs return 401
  to anon; admin RPCs additionally guard with `is_admin()` internally. Booking/payment invariants
  (capacity oversell guard, held→confirmed, webhook idempotency = 1 payment row, hold-expiry frees
  the seat, paid-but-no-seat anomaly) all verified against the live RPCs in a rolled-back transaction.
  pg_cron jobs `expire-stale-holds` (every min) + `close-past-departures` (daily) active. Residual:
  Supabase Auth "leaked password protection" is OFF (admin-only login — low priority)._
- [ ] No secrets in the repo or client bundle; production env vars set in the host.
- [ ] Customer PII (name/phone/email) is stored/logged only where needed.
- [x] **Payment-bypass hole on `confirm_registration` closed** (QA sweep 2026-10-09). The
  SECURITY DEFINER `confirm_registration(uuid, uuid)` flipped a booking `held → confirmed` on a
  token match alone and was granted to `anon`/`authenticated`/`PUBLIC`, so a customer could confirm
  a seat for free from devtools. Migration `20261009120000_revoke_confirm_registration_public_grant.sql`
  revokes it down to `service_role` (applied to prod + in repo). The real confirm path
  (`record_payment_and_confirm`) is unaffected.
- [x] **Bot-gate + rate-limit now fail CLOSED in production** (QA sweep 2026-10-09). `verifyTurnstile`
  and `checkContactRateLimit` previously bypassed silently when their env (`TURNSTILE_SECRET_KEY` /
  Upstash) was missing, in any environment. They now reject on a production deployment
  (`isProductionDeployment()`, `src/lib/env/deployment.ts`) so a missing key surfaces as a visibly
  broken contact form instead of an open gate. **Still must set the prod keys** (see Leads section) —
  the fail-closed is a backstop, not a substitute.
  - _2026-12-15 (UPDATED): **Turnstile is now OPTIONAL** — `verifyTurnstile` fails **open** (allows)
    when `TURNSTILE_SECRET_KEY` is unset, in all environments. The contact form at launch is protected
    by the **honeypot + the Upstash per-IP rate limit** (which is now configured via the Vercel Upstash
    integration; `resolveRedisRest` reads its prefixed `*_KV_REST_API_URL/_TOKEN` vars). Turnstile
    auto-re-enables the moment both keys are set — recommended to add post-launch for stronger bot
    protection. The rate-limiter still fails **closed** in production when Upstash is unset._
- [x] **Double-cancel double-refund race fixed** (QA sweep 2026-10-09). `cancel-booking.ts` used to
  `provider.refund()` *before* flipping the row, so two near-simultaneous admin cancels both refunded
  at Cardcom while the ledger showed one. Reworked into a two-phase flow
  (`20261009130000_admin_cancel_atomic_claim.sql`, applied to prod + in repo): `admin_begin_cancellation`
  transitions the booking under a row lock and only the winner (`did_cancel=true`) refunds;
  `admin_record_refund` records it idempotently. Covered by `test/reservation/admin-cancel-atomic.integration.test.ts`
  (incl. a concurrent-claim test). _Residual: a Cardcom refund-API failure now leaves the booking
  cancelled-but-unrefunded (loud error → manual Cardcom refund), a deliberate trade vs. the previous
  silent double-refund._

## 🚨 Security: self-promotion to admin (fix authored, must be applied)

- [ ] **Apply `20261204150000_profiles_role_lockdown.sql` to Preview AND prod now** — not tied to
  any feature. Before it, any user who signs up could `PATCH /rest/v1/profiles` with
  `{"role":"admin"}` using the public anon key and their own token, and become admin (all admin
  RLS and RPCs, customer PII, refunds). Verified exploitable locally. The fix revokes client
  writes to `role` and adds a trigger that refuses role changes by non-admins. Regression test:
  `test/reservation/profiles-role.integration.test.ts`. After applying, check in prod that no
  unexpected `profiles.role = 'admin'` rows exist (`select id, created_at from profiles where
  role = 'admin'`) and demote any you don't recognise.

## December 2026 review (booking guards + admin scale)

- [ ] **Apply `20261226120000_rls_is_admin_once.sql` and `20261226130000_booking_guards.sql`** to
  Preview, then prod. The app works before and after; until then private trips stay readable through
  the API and a paid booking can be cancelled from its link without a refund.
- [ ] **No rate limit on registration.** `book_trip` is callable by anyone, so a script could hold
  every seat of a departure for 40 minutes at a time. `submit_lead` can also be called directly, past
  the contact form's rate limit. A real fix needs these RPCs to be reachable only from our server.
- [ ] **A customer charged twice** (paid in two tabs) is flagged on the departure's bookings page, but
  the second charge has to be refunded by hand in Cardcom; cancelling the booking would ask Cardcom
  to return both amounts against one transaction.

## Black Canyon admin section (`bc_*`, design: `docs/black-canyon-admin-design.md`)

- [ ] **Apply the four `bc_*` migrations, in this order, before merging** (`kama_trails_preview`
  first, then `kama_trails`). All are additive, and the code errors without them:
  1. `20261204120000_bc_foundation.sql`: tables, RLS, audit.
  2. `20261204130000_bc_operations.sql`: the write RPCs.
  3. `20261204140000_bc_settings_and_detail.sql`: without it the day page, attendance and CSV export
     fail on `is_active`.
  4. `20261204160000_bc_status_guards.sql`: confirm only an undecided reservation; changes only on a
     confirmed one.
- [ ] **Match the Vercel function region to the Supabase region.** The repo sets none, so every
  database call may cross an ocean, which is felt on each admin click. Compare Vercel → Settings →
  Functions with Supabase → Settings → General. Also check that Supabase uses asymmetric JWT signing
  keys: with the legacy secret, `getClaims()` (`src/proxy.ts`) still makes a network call.
- [ ] **Stricter-than-Django RPC rules to confirm with Stav:** `bc_add_reservation` needs seats ≥ 1;
  `bc_add_change` requires reduce < 0 / increase > 0 (cancel ignores the delta) so a sign typo
  cannot raise the approved seats; `bc_cancel_by_authority` and `bc_decide_change` are idempotent.
- [ ] **Retention is not scheduled.** `bc_anonymize_old_bookings()` exists but nothing calls it and
  `bc_business_rules.booking_retention_months` is NULL (= never anonymize). Decide the retention
  period (design §12 Q3); if wanted, enable `pg_cron` and schedule it. Do not enable silently.
- [ ] **Confirm CI is green for `test/black-canyon/*.integration.test.ts`** ("DB integration
  tests" job — no workflow change needed). They pass locally against a fresh `supabase db reset`
  (180 tests). _Heads-up: on newer Supabase stacks new public tables get no automatic grants, so
  every `bc_*` migration states its grants explicitly; keep doing that._
- [ ] Business rules are unverified (cancellation days/cutoff, holidays, prices) — confirm with
  Stav before relying on the deadline flags (design §12 Q4).
- [x] **Black Canyon browser smoke is in CI** (`e2e/black-canyon.spec.ts`, run by the existing
  "Flow (e2e) smoke" job): anonymous / non-admin refusal plus create reservation → booking →
  payment → safe CSV. It does not cover settings, reservation detail edit/changes, attendance or
  cancel flows; extend it if those should block merges.
- [ ] **Booking cancel does not adjust price / paid / payment status** (same as Django; design §12).
  Confirm with Stav whether a refund-pending status should be set automatically. Phase 5.
- [x] **Notice banners no longer come from the URL**: a one-time `bc_flash` cookie (scoped to
  `/admin/black-canyon`, 60 s, SameSite=Strict) carries them, so customer names stay out of URLs/logs
  and a crafted link cannot show an admin a fake banner. `src/lib/admin/black-canyon/flash.ts`.
- [ ] **UX review leftovers (not fixed yet):** money shows agorot only when present, so one
  column can mix "₪512,170.50" and "₪20,800"; debts dates are numeric while other screens use
  "23 בפברואר"; confirm accepts more approved seats than requested without a warning; attendance
  "fewer came" doesn't require an absence reason; an approved "cancel" change still shows the full
  amount due as open debt (product decision with Stav). Review of Dec 2026.
- [ ] **CSV export contains PII and is not audit-logged.** Admin-only (403 otherwise). Decide if
  exports need an audit row. `black-canyon/export/bookings/route.ts`. Phase 6.
- [ ] **Anonymization execution is not exposed in the UI** (dry run only) and not scheduled; see the
  retention item above. Phase 7.
- [ ] **Every new Black Canyon action must use `runAsAdmin` / `saveAndRedirect`, and every route
  handler `adminClientOrNull`** (`admin-client.ts`): the layout's check does not protect them.

## Operational readiness

- [ ] Error monitoring / logging wired for production.
- [ ] DB backups configured and a restore tested.
- [x] Custom 404 page in Hebrew RTL. _Done (2026-12-04): `src/app/not-found.tsx`
  (noindex). Still open: a custom `error.tsx` / `global-error.tsx` boundary in Hebrew RTL
  for runtime render errors — nice-to-have, not launch-blocking._
- [ ] Analytics installed (as decided).
