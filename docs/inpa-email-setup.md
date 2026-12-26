# INPA emails: how it works and how to set it up

The INPA (רשות הטבע והגנים) emails the business about every Black Canyon order. A small script in the
business Gmail account sends those emails to the site, which offers each one as an update under
`/admin/black-canyon/inpa-emails`. **Nothing changes until an admin approves.**

| Step | Where |
|---|---|
| Find new INPA emails every 5 minutes and send them | `scripts/gmail/inpa-email-forwarder.gs` (runs in Google Apps Script) |
| Authenticate, parse, store the facts | `src/app/api/inpa-email/route.ts` → `src/lib/inpa-email/` |
| Approve or dismiss | `inpa-emails/page.tsx` → `bc_apply_inpa_email` / `bc_dismiss_inpa_email` |

| Email | What approving does |
|---|---|
| ממתין לאישור | adds a `submitted` reservation (amount = seats × the price in the email) |
| אושרה הזמנתך | confirms it, or adds it confirmed if the first email never arrived |
| בוטלה לבקשתכם | confirmed → an approved `cancel` change; not yet confirmed → `cancelled_by_us`. The amount due is kept, because a late cancellation is still charged |
| anything else (refusal, quantity change, …) | nothing: shown for manual handling |

## Privacy and security

- **Stored:** type, order number, date, seats, price, time received, Gmail message id. **Never stored or logged:**
  the email's text or subject, names, phone numbers, addresses. "פתיחת המייל ב־Gmail" opens the original.
- The script has **read-only** Gmail access and sends only messages from the one configured address. Google has no
  narrower permission, so the script itself could read the whole mailbox: protect the Google account with 2-step
  verification and do not share the script project.
- The endpoint is closed until both variables below are set, and compares the secret in constant time.
- The intake role may only add rows. Admins read them and change them only through the two RPCs.
- An email whose sender Gmail did not authenticate is marked with a warning.
- This repository is public: **no real emails, addresses or secrets in code, tests, issues or commits.**

## Setup (once)

1. Apply `supabase/migrations/20261227090000_bc_inpa_emails.sql` (Preview first, then main).
2. Create a secret: `openssl rand -hex 32`.
3. In Vercel, add as **sensitive** variables and redeploy:
   - `INPA_EMAIL_SECRET`: the secret (at least 32 characters; use a different one for Preview).
   - `INPA_EMAIL_SENDERS`: the exact address the INPA sends from (comma-separated if several).
4. Signed in to the Google account that receives the emails, open <https://script.google.com> → **New project**.
5. Paste `scripts/gmail/inpa-email-forwarder.gs` over `Code.gs`. In Project Settings tick
   "Show appsscript.json", and paste `scripts/gmail/appsscript.json` over it.
6. Project Settings → **Script properties**: `ENDPOINT_URL` (`https://<site>/api/inpa-email`), `SECRET` (as in step 3),
   `SENDER` (the INPA's address).
7. Choose the function `install` and press **Run**. Google warns that the app is unverified, because it is your own
   private script; approve it. It sends the last 14 days and then runs every 5 minutes.
8. Check that the emails appear under "מיילים מהרשות".

## When something goes wrong

Google emails the account owner when a run fails; the number is the site's answer. Unsent emails are retried for 14 days.

| Answer | Meaning |
|---|---|
| 401 | `SECRET` differs from `INPA_EMAIL_SECRET` |
| 403 | the sender is not in `INPA_EMAIL_SENDERS` |
| 503 | the site's variables are missing or the secret is too short |
| 500 | the database refused; check that the migration was applied |

To replace the secret, change it in Vercel and in the script properties. To stop, delete the trigger in the script
project, and remove its access at <https://myaccount.google.com/permissions>.
