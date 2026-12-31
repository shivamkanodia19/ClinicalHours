# Email: live state and delivery tracking

Date: 2026-12-06.

Summary:
1. Email is live. 200 of about 1,008 "ClinicalHours is back up" notes went out on 2026-12-04 and 12-05; 809 are left.
2. Resend reports 3 bounces (1.5%) and no spam complaints for those 200. The stop line is 2% bounces.
3. Password reset mail works (checked live 2026-12-06). It now uses the shared letter layout and is logged.
4. New: delivery tracking (delivered, bounced, spam report), a do-not-mail list, and a daily budget that keeps 15 mails for account email.
5. Not live until the owner steps below are done: migration `20261225000100`, six function deploys, the Resend webhook.

## What we found (2026-12-06)

- Sender `ClinicalHours <hello@updates.clinicalhours.org>`, domain verified in Resend (us-east-1), open and click tracking off. Reply-To is the ClinicalHours Gmail inbox.
- `email_log`: 200 rows, all `sent`. "Sent" only means Resend accepted the mail. Nothing told us about bounces.
- Resend's own list for the 200: 3 bounced, 1 delayed, the rest delivered. No suppressions, no webhooks.
- Preferences: 3 students turned announcements off, 1 unsubscribed from everything.
- One run of 100 used the whole free daily quota (100 a day, resets at midnight UTC). A student asking for a password reset or a confirmation mail later that day would have got an error.
- Password reset: works, delivered in seconds. The old function logged addresses and part of the API key, answered differently when an account existed, and used an old purple template.
- `send-notifications` is not scheduled. Keep it off until the announcement is done: they share the daily quota.
- Replies from students go to the Gmail inbox. The app does not see them. See "Replies" below.

## What changed in this PR

| Piece | What it does |
| --- | --- |
| `supabase/functions/resend-webhook` | Public endpoint for Resend delivery events. Checks the Svix signature (`RESEND_WEBHOOK_SECRET`), then calls `email_record_event`. |
| `email_log.status` | Also `delivered`, `bounced`, `complained`. A weaker event never overwrites a stronger one. |
| `email_suppressions` | Do-not-mail list. A permanent bounce or a spam report adds the address. `email_eligible()` skips it. |
| Daily budget | `runJobs` sends at most `EMAIL_DAILY_LIMIT` (default 100) minus `EMAIL_DAILY_RESERVE` (default 15) minus today's sends. The rest waits for the next run. |
| `send-password-reset` | Shared layout, same answer for every address, no address or key in logs, link on `www`, logged as kind `password_reset`. |
| `send-verification-email` | No address in logs; logged as kind `verification`. |
| Admin > Ops tools > Email | New "Delivery" section: today's budget, sends by campaign with delivered, bounced and spam counts, a "Stop and check" badge, the do-not-mail list. Password reset preview. |

Tests: `src/lib/email/delivery.test.ts` (budget, signature check, event mapping, reset template, health rules). The migration was run against production inside a rolled-back transaction, including calls as `authenticated` and `anon` (both denied).

## Rollout state (2026-12-06, later the same day)

- Done: migration `20261225000100` applied and checked (authenticated role is denied on the new table and functions; a permanent bounce after a transient one suppresses the address).
- Done: six functions deployed (`resend-webhook`, `send-password-reset`, `send-verification-email`, `send-announcement`, `email-status`, `send-notifications`). They were deployed as single-file bundles of the code in this PR.
- Done: Resend webhook created for delivered, bounced and complained events.
- Done: `RESEND_WEBHOOK_SECRET` set; delivery events are recorded.
- Done: recipient detail in Admin > Email > Delivery (migration `20261226000100`, function `email-delivery`).
- Done: engagement (migration `20261227000100`). Opens from Resend's open pixel (an estimate: Apple Mail opens everything). Clicks from our own redirect `email-click`, which checks an HMAC so links cannot be forged or used as an open redirect; clicks within 30 seconds of sending or from scanner user agents are kept as likely_bot and not counted. "Used the site" is a clean signed-in tracking event within 7 days after the email. Account mail (verification, reset) is never click-tracked. Where an email landed (inbox, promotions, spam) cannot be known by any sender; Gmail Postmaster Tools gives a domain-level spam rate if the owner sets it up.
- Open: one live password reset from the site after deploy, and a look at Admin > Email > Delivery.
- Not deployed: fixes to the older hospital-side senders (sender address, no addresses in logs).
- Not done, owner decision: postal address in the footer of non-account mail (`EMAIL_POSTAL_ADDRESS` is read but not printed), in-app reply threads.

## Owner steps to turn it on

1. Apply the migration: `supabase db query --linked -f supabase/migrations/20261225000100_email_delivery.sql`.
2. Deploy: `resend-webhook`, `send-password-reset`, `send-verification-email`, `send-announcement`, `email-status`, `send-notifications` (each with `supabase functions deploy <name> --project-ref txtzthvqbmcfciujrbpk`).
3. In Resend > Webhooks add `https://txtzthvqbmcfciujrbpk.supabase.co/functions/v1/resend-webhook` with the events `email.delivered`, `email.bounced`, `email.complained`. Copy the signing secret and run `supabase secrets set RESEND_WEBHOOK_SECRET=<value> --project-ref txtzthvqbmcfciujrbpk`. Never put the value in chat or git.
4. Ask for a password reset on the live site. Check the mail, then check that Admin > Email > Delivery shows one "Password reset" row that moves to Delivered.
5. Keep sending the announcement, now 85 a run. 809 left is about 10 days on the free plan.
6. Events for the first 200 mails are in the past and will not be replayed. Their rows stay "No report yet". The three bounced addresses are not on the do-not-mail list; Resend lists them under Emails, status Bounced.

If Resend moves to a paid plan, set `EMAIL_DAILY_LIMIT` to the new daily cap (and `EMAIL_DAILY_RESERVE` if 15 is too few).

## Replies

Replies land in the Reply-To Gmail inbox. That is the simplest setup and it works. To read reply threads inside the admin page, Resend would have to receive mail for a domain we own (an MX record on a subdomain such as `reply.clinicalhours.org`), a function would store each inbound message, and the admin page would show it per student. Not built. Decide first whether Gmail is enough.

## Rules that still hold

No open or click tracking. Never mail `ch-persona-*` or internal accounts. Do not use `send-mass-email` or `send-approved-campaign`. Stop a campaign when bounces pass 2% or anyone reports spam.
