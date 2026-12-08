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
- [ ] **Legal sign-off** (Ran): waiver + cancellation-policy text finalized →
  `WAIVER_VERSION` / `POLICY_VERSION` bumped (app constant **and** the DB `book_trip` /
  `admin_book_private_trip` migration together).
- [ ] **GTM** (`GTM-N3C4822`) conversion trigger re-pointed to the `booking_confirmed`
  dataLayer event (Stav's GTM login); confirm/add a GA4 tag inside the container if wanted.
- [ ] `src/content/legal/privacy.md` corrected to match reality (GTM + Google Ads; the
  Meta-Pixel/GA claims are legacy — the live site has neither).
- [ ] The ₪1 live-test charge (`270117633`) voided in the Cardcom dashboard.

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

## 🔒 Later — the irreversible step (NOT at cutover)

Keep **WordPress + its database alive** and the **old DNS values saved** for ~1–2 weeks.
If anything is wrong, revert the DNS records (fast, thanks to the low TTL) → back on
WordPress. Only once rankings/traffic are stable and error-free do you **decommission
WordPress** — that is the point of no return. The DNS flip (E) is reversible; tearing down
the old site is not.

---

## Account/ownership transfer to Stav (separate from DNS)

- [ ] **Supabase** `kama_trails` → transfer to an org Stav owns (or add him as org Owner);
  **rotate the service/secret keys afterward**.
- [ ] **Vercel** project → transfer to Stav's team (env vars travel with it) or add as Owner.
- [ ] **GitHub** `nivishay/kama-Trails-new` → transfer repo or add Stav as admin; reconnect
  Vercel's git integration.
- [ ] **Google** (GTM `GTM-N3C4822`, Ads `AW-10815899598`, GA4, Search Console) → grant Stav
  admin / transfer ownership.
- [ ] **Domain** registrar/DNS → ensure Stav controls it. **Cardcom** (198493) is already his.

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
