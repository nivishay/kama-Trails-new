# Kama Trails — Go-Live Runbook (domain cutover)

Step-by-step to move `kamatrails.co.il` from the old WordPress site to this app,
**up to and including the DNS cutover**. The DNS flip is *reversible*; the only
*irreversible* step (decommissioning WordPress) comes later and is called out at
the end. See [`pre-launch-checklist.md`](./pre-launch-checklist.md) for the full
item list and [`CLAUDE.md`](../CLAUDE.md) (SEO north star) for context.

Legend: `[ ]` open · `[x]` done.

---

## A. Gates — must be true before you start

- [ ] **Vercel prod env** complete: live Cardcom keys (`CARDCOM_API_NAME` **with the
  `SK-` prefix**, `CARDCOM_API_PASSWORD`, `CARDCOM_TERMINAL_NUMBER=198493`), Turnstile
  + Upstash secrets, and `PAYMENT_PROVIDER` **not** set to `fake`.
- [ ] **Real departures + prices created** by Stav in `/admin/departures`. ⚠️ The
  catalog is empty after the 2026-12-08 production cleanup — without real departures
  every trail shows "אין תאריכים קרובים" at launch.
- [x] **Legal sign-off** (Ran): waiver + cancellation-policy text + version constants.
  _Confirmed done — no further change needed (2026-12-08)._
- [ ] **GTM / Google Ads conversion** wired (Stav's GTM login) — **NOT a launch blocker**;
  can be done any time, including after the transfer. Full steps in **section G** below.
- [x] `src/content/legal/privacy.md` corrected to match reality. _Done (2026-12-08):
  rewrote the cookies section → Google Tag Manager + Google Ads (GA "may be used"),
  **removed the false Meta/Facebook Pixel section**, and the consent clause now states
  tracking is opt-in/blocking (loads only after "לאשר הכול")._
- [x] The ₪1 live-test charge (`270117633`) voided in the Cardcom dashboard. _Confirmed._

## B. Stage on Vercel — reversible, no public impact

- [ ] In **Vercel → Project → Domains**, add `kamatrails.co.il` **and**
  `www.kamatrails.co.il`. Vercel shows the exact DNS records and starts cert issuance.
  *Adding the domain here does not change public DNS.*
- [ ] Record the **A/ALIAS value Vercel displays** for the apex and the `CNAME` for `www`
  (use what the dashboard shows — don't hardcode an IP).

## C. Pre-cutover verification — check before you redirect

**Level 1 — on the deployment URL (full, valid HTTPS):**
- [ ] SEO: titles/descriptions/canonical, `sitemap.xml`, `robots.txt`, JSON-LD, old→new
  redirects, custom 404. _(Automated audit passed 2026-12-08 — see appendix.)_
- [ ] Functional: a real **booking → payment → success → receipt**, plus an admin
  cancel/refund.
- [ ] Cookie consent: GTM loads **only** after "לאשר הכול".

**Level 2 — preview the real domain privately (optional but recommended):**
- [ ] Add `<Vercel-IP>  kamatrails.co.il` to your machine's hosts file
  (`C:\Windows\System32\drivers\etc\hosts`), `ipconfig /flushdns`, browse
  `https://kamatrails.co.il` — you hit the new app while the public still sees WordPress.
  Verify canonicals/sitemap show `kamatrails.co.il` once `NEXT_PUBLIC_SITE_URL` is updated.
  ⚠️ The cert may not validate until public DNS points at Vercel — fine for checking
  content/SEO; do the valid-cert payment test on the deployment URL (Level 1).

## D. Lower DNS TTL — ~24h before cutover

- [ ] At the registrar, drop the TTL on the records you'll change to **300s** so both the
  cutover and any rollback propagate in minutes.

---

## ⬇️ E. THE CUTOVER — public switch (still reversible)

- [ ] Freeze WordPress content edits.
- [ ] In Vercel prod env set **`NEXT_PUBLIC_SITE_URL=https://kamatrails.co.il`** →
  **redeploy**. (Currently the interim alias `kama-trails-new-five.vercel.app`; SEO
  canonicals + Cardcom redirect/webhook URLs are built from this var.)
- [ ] At the registrar, point the records at Vercel (apex A/ALIAS + `www` CNAME from B).
- [ ] Wait for propagation + Vercel domain/cert → **Valid Configuration** (green).

## F. Immediately after the flip — verify live

- [ ] Homepage over **HTTPS** on `kamatrails.co.il` (valid cert).
- [ ] One real **booking + payment** on the live domain (webhook hits the right host).
- [ ] 3–4 old→new redirects resolve.
- [ ] `sitemap.xml` / `robots.txt` show the real domain → **resubmit the sitemap in Google
  Search Console**; request indexing of key pages; watch Coverage. (Same domain → no
  Change-of-Address needed.)
- [ ] GTM fires after consent; a test conversion appears in Google Ads / GTM Preview.

---

## G. GTM / Google Ads conversion — final plan (not a launch blocker)

**Effect:** GTM has **no effect on SEO** (it loads deferred + consent-gated). It matters
only for **Google Ads conversion measurement + smart bidding**. Ads keep running without
it — only the "which click produced a booking" signal is missing until it's wired. Safe to
do any time: before cutover, right after, or even after the account transfer.

**Stav's existing Google Ads conversion actions (from the 2026-12-15 screenshot).** Five
conversion actions exist in the account; only **three are website-driven** and all three are
**GA4-sourced** ("אתר אינטרנט Google Analytics (GA4)"), not direct gtag/Ads tags:

| # | Conversion action | Source | Website-driven? | Code event now wired |
|---|---|---|---|---|
| 1 | Calls from ads | Call from ads | ❌ no — Ads call-extension native | — (nothing to wire) |
| 2 | Android installs (all other apps) | Google Play | ❌ no — app install, no app | — (nothing to wire) |
| 3 | kamatrails.co.il (web) click tel | **GA4** | ✅ phone-link tap | `tel_click` |
| 4 | kamatrails.co.il (web) WhatsApp | **GA4** | ✅ WhatsApp-link tap | `whatsapp_click` |
| 5 | kamatrails.co.il (web) lead form | **GA4** | ✅ contact-form submit | `lead_form_submit` |

**Done in code — nothing more to build (2026-12-15):**
- The app loads container **`GTM-N3C4822`**, consent-gated (only after "לאשר הכול").
- `/checkout/success` pushes a **`booking_confirmed`** dataLayer event with `transaction_id`
  (the booking access token), `value`, and `currency: ILS`
  (`src/lib/analytics/gtm.ts`, `src/app/checkout/success/booking-status-poller.tsx`).
- The three GA4 web micro-conversions now push dataLayer events, each consent-gated via the
  reusable `ConversionLink` island / a consent check (`src/components/analytics/conversion-link.tsx`,
  `src/lib/analytics/gtm.ts` → `pushConversionEvent`):
  - **`tel_click`** — every public phone link (footer + `/contact`).
  - **`whatsapp_click`** — the floating WhatsApp-group button + the WhatsApp social icon.
  - **`lead_form_submit`** — fired once when the `/contact` form submit succeeds server-side.
- **Scope note (updated 2026-12-15):** the earlier "no contact-form event" decision is
  **reversed** — Stav's account has a live GA4 **lead-form** conversion, so we now fire
  `lead_form_submit` to feed it.

**⚠️ Two dependencies these GA4 conversions rely on (Stav's GTM/GA4 login):**
1. **GA4 must load on the new site.** Because conversions 3–5 are GA4-sourced, a **GA4
   Configuration / Google tag must fire inside `GTM-N3C4822`**. It almost certainly already
   does (GA4 runs on the old site and these conversions have live values), and loading the
   same container on the new app carries it over — but **confirm it in GTM** (the `G-` id was
   not visible in page source; it's GTM-managed). Without GA4 loading, pushing our dataLayer
   events does nothing.
2. **Our dataLayer events must be mapped to GA4 events.** Pushing `tel_click` etc. is
   necessary but not sufficient — GTM has to turn each into a GA4 event that the conversion
   imports.

**Stav's GTM steps (~10 min, at `tagmanager.google.com` → container `GTM-N3C4822`):**
- [ ] Confirm a **GA4 Configuration / Google tag** exists and fires on all pages (dependency #1).
- [ ] For each of the 4 dataLayer events (`booking_confirmed`, `tel_click`, `whatsapp_click`,
  `lead_form_submit`): create a **Custom Event trigger** with that exact event name, and a
  **GA4 Event tag** that fires on it — name the GA4 event so it matches the key event each
  existing conversion imports (the GA4 event name is set in the tag, so it need not equal our
  dataLayer name). The old Elementor form-submit / auto-click triggers won't fire on the new
  React site — that's why we push explicit events instead.
- [ ] For **`booking_confirmed`**: also map `value` / `currency` / `transaction_id` from
  dataLayer variables so the booking records the amount and de-duplicates on a page refresh.
- [ ] **Preview** → tap a phone link, the WhatsApp button, submit the contact form, and run a
  test booking → confirm each event fires and reaches GA4/Ads → **Publish** the container.

**⚠️ Gap worth flagging:** Stav's five conversion actions include **no paid-booking / purchase
conversion** — yet the booking is the most valuable signal and `booking_confirmed` is already
wired in code with no receiver. Recommend Stav **create a new GA4 key event + Ads conversion**
for `booking_confirmed` (web, value = booking amount) so paid bookings are counted and smart
bidding can optimize toward revenue, not just lead-form/phone taps.

**Transfer caveat:** keep the **same `GTM-N3C4822` container** through the handover — add Stav
as admin / transfer ownership; do **not** delete-and-recreate it. The ID is hardcoded in the
app, so a new container ID would need a code change + redeploy.

**Timing:** until it's wired, bookings aren't recorded as Google Ads conversions (not
retroactive) and smart/automated bidding has no signal to optimize toward. If Stav runs
conversion-based campaigns, do it soon after cutover; otherwise whenever is convenient.

---

## 🔒 Later — the irreversible step (NOT at cutover)

Keep **WordPress + its database alive** and the **old DNS values saved** for ~1–2 weeks.
If anything is wrong, revert the DNS records (fast, thanks to the low TTL) → back on
WordPress. Only once rankings/traffic are stable and error-free do you **decommission
WordPress** — that is the point of no return. The DNS flip (E) is reversible; tearing down
the old site is not.

---

## Account & asset ownership transfer to Stav

The handover of every system to Stav's own accounts. Two models: **full transfer**
(recommended — true ownership, Niv fully out) or **add-as-admin** (Niv keeps the
account, Stav co-admins). Do these **after** cutover is verified and stable, so the
live site is never mid-transfer. **Prereq:** Stav creates his own accounts first
(Supabase, Vercel, GitHub, Cloudflare, Upstash) — Google/Cardcom he already has.

### 1. Supabase — project `kama_trails` (ref `nbjkcszrxtpkbqyaccmw`)
- [ ] Stav creates a Supabase account + an **organization** (billing lives on the org;
  move the paid plan to his org).
- [ ] Transfer the project: **Project Settings → General → Transfer project** → to Stav's
  org (he accepts). Storage (`trip_photos` bucket) + the DB travel with it.
- [ ] (Optional) transfer/retire the `kama_trails_preview` dev project too.
- [ ] **After transfer, rotate** the DB password + the `service`/`secret` and
  `publishable`/`anon` keys, then update them in Vercel env. (Niv held these — see
  "Security hygiene" below.)

### 2. Vercel — the project (currently under `nivishays-projects`)
- [ ] Stav creates a Vercel account/team (billing on his team).
- [ ] **Project Settings → Advanced → Transfer Project** → to Stav's team (he accepts).
  Env vars and attached domains travel with it.
- [ ] Verify the Git integration still points at the repo (reconnect after the GitHub
  transfer below if needed).

### 3. GitHub — repo `nivishay/kama-Trails-new`
- [ ] Transfer the repository: **Settings → General → Danger Zone → Transfer ownership**
  → to Stav's GitHub account/org (he accepts). *(Or, to keep it under Niv: add Stav as an
  admin collaborator — but full transfer is the clean handover.)*
- [ ] Reconnect Vercel → Git to the new repo location and confirm a deploy builds.

### 4. Google assets (Stav's business — move to his Google account)
- [ ] **Google Tag Manager** (`GTM-N3C4822`): add Stav as Account **Admin**; after he
  confirms, remove Niv's access.
- [ ] **Google Ads** (`AW-10815899598`): ensure Stav is Admin on the account.
- [ ] **Google Analytics** (GA4, if one exists in the container): Admin → Stav.
- [ ] **Google Search Console** (`kamatrails.co.il` property): add Stav as **Owner** and
  verify ownership (needed for sitemap submission + indexing monitoring).

### 5. Domain registrar — `kamatrails.co.il`
- [ ] Ensure Stav controls the registrar account (domain registration + renewal + DNS).
  If it's under Niv/a third party, transfer the domain registration to Stav's registrar
  account. *(This is separate from the DNS cutover in section E.)*

### 6. Third-party service secrets (hand over or recreate under Stav)
- [ ] **Cloudflare Turnstile** (bot-gate site+secret keys): recreate under Stav's Cloudflare
  account (or transfer), update Vercel env.
- [ ] **Upstash Redis** (rate-limit URL+token): recreate under Stav's Upstash account (or
  transfer), update Vercel env.
- [ ] **Cardcom** (terminal `198493`): already Stav's — just confirm he has dashboard login
  and the **live** API keys in Vercel are current. No transfer needed.

### 7. Security hygiene (after Stav confirms everything works)
- [ ] **Rotate every secret Niv had access to:** Supabase DB password + service/anon keys,
  Cardcom API password (if shared), Turnstile secret, Upstash token. Update Vercel env with
  the rotated values and redeploy.
- [ ] Remove Niv's membership from each account once Stav confirms the live site is healthy
  (keep access during the rollback safety window).
- [ ] Delete local `.env` / backups holding old secrets from Niv's machine.

---

## Appendix — automated SEO audit snapshot (2026-12-08)

Run against `kama-trails-new-git-main-nivishays-projects.vercel.app`:
- All public pages HTTP 200 with unique title/description/H1 and a canonical.
- JSON-LD: Organization + WebSite sitewide; Product + Offer + BreadcrumbList on trail pages.
- GTM `GTM-N3C4822` absent from server HTML (consent-gated, loads client-side after accept).
- `sitemap.xml` 200 (26 URLs); `robots.txt` disallows `/admin` `/checkout` `/api`, links the sitemap.
- Old WordPress URLs redirect to the correct new routes (permanent, **two-hop**: trailing-slash
  strip → path redirect — acceptable; deliberate per `next.config.ts`).
- Custom 404 returns 404.
- ⚠️ Canonicals/sitemap/robots currently emit `kama-trails-new-five.vercel.app` → must become
  `kamatrails.co.il` via `NEXT_PUBLIC_SITE_URL` at cutover (step E).
