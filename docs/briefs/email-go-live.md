# Brief: email go-live

Update 2026-12-06: steps 1 to 9 are done and email is sending. Read `docs/product/2026-12-email-status.md` for the live state and what is left. The text below is the original checklist.

Summary:
1. The whole email system is built and unit-tested but has never sent a message.
2. It needs a Resend key, a verified sending domain, a postal address and a few secrets.
3. After a test send, the "we're back" announcement goes to about 994 verified students, 100 a day on the free plan.
4. Then saved-place alerts and the weekly digest are scheduled.
5. Source of truth: `docs/product/2026-12-email-plan.md`. This brief is the checklist version.

## Goal

Turn email on safely: reminders, saved-place alerts, one "we're back" note, and a weekly digest, without hurting the new domain's reputation.

## Why now

Email is the return loop for seekers, who will not come back on their own (`docs/product/2026-12-stickiness-decisions.md`, Decision 2). Today the app says "Email sending is paused right now".

## What we know

- Built in PR #61 (`supabase/functions/_shared/email/`, functions `send-announcement`, `send-notifications`, `email-unsubscribe`, `email-status`; migration `20261211000100_email_system.sql`). Tests: `src/lib/email/email.test.ts`.
- Not verified anywhere: the migration was not applied when the plan was written (check with `supabase db query`), functions may not be deployed, no real send happened.
- DNS today (checked 2026-12-01): no MX and no SPF on `clinicalhours.org`; nameservers at Namecheap; a stray `mail.clinicalhours.org` TXT exists, so use `updates.` not `mail.`.
- Audience: 994 verified non-internal accounts; 157 ticked the old opt-in box (114 verified). Free Resend plan: 100 mail a day, 3,000 a month.
- `send-reminders` is now a 410 stub. `send-mass-email` and `send-approved-campaign` are legacy (see the tech-debt brief). Do not use them.

## Hypotheses / risks

- Domain reputation: a new domain sending 994 mails at once looks like spam. Mitigation: 100 a day, newest-active first.
- Gmail may file the announcement under Promotions. Normal.
- Some old accounts will not remember signing up; expect a few complaints. Stop if bounces exceed about 2%.
- The "we're back" copy (`BACK_ONLINE` in `supabase/functions/_shared/email/templates.ts`) says accounts and saved places are still there. Confirm that is true first.

## Steps (owner steps marked O)

1. O: create a Resend account and an API key with "Sending access".
2. O: in Resend add the domain `updates.clinicalhours.org` (US region). Copy the DKIM, SPF and return-path MX records into Namecheap Advanced DNS. Click Verify.
3. O: add `_dmarc` TXT `v=DMARC1; p=none; rua=mailto:clinicalhours.org@gmail.com;`. Move to quarantine only after weeks of clean reports.
4. O: supply the postal address for footers (CAN-SPAM). The announcement refuses to run without it.
5. Set secrets (values never in chat or git): `RESEND_API_KEY`, `EMAIL_FROM` (`ClinicalHours <hello@updates.clinicalhours.org>`), `EMAIL_REPLY_TO` (the Gmail address), `EMAIL_POSTAL_ADDRESS`, `CRON_SECRET`. Command: `supabase secrets set NAME=value --project-ref txtzthvqbmcfciujrbpk`.
6. Confirm the migration is applied (`email_preferences`, `email_log` exist); apply by hand if not.
7. Deploy: `send-announcement`, `send-notifications`, `email-unsubscribe`, `email-status`, `send-verification-email`, `notify-application-status`, `send-contact-email`, `send-password-reset`, `submit-position-application`. (`send-reminders` stays a 410 stub.)
8. Admin > Ops tools > Email: setup list all green, preview each template, "Send test to me". In Gmail "Show original": SPF, DKIM, DMARC all PASS, Unsubscribe link shown at top.
9. Dry run, read counts, then send the first 100. Check bounces and spam placement. Repeat daily (100, 100, then 200 a day if on a paid plan). Free plan finishes in about 10 days.
10. Schedule `send-notifications` (SQL is in the header of `supabase/functions/send-notifications/index.ts`) and the saved-place detect job. Do not schedule while the announcement is still draining: they share the 100 a day.
11. O: turn on Supabase "Confirm email" once sending works (needed by the security fix H1 in `docs/security/2026-12-security-review.md`).
12. Add `updates.clinicalhours.org` to Google Postmaster Tools.

## Later in this area

- Saved-place alerts by email (detect job already runs every 6 hours in-app).
- Weekly digest ("new near you"): off by default, opt-in in Settings.
- **Parked (owner put it on hold):** an email-only "tell me when this opens" for visitors with no account. Decision 2 in the stickiness doc argues for it because phone visitors bounce at 79%. Needs a consent record and double opt-in.

## Files and tables

`docs/product/2026-12-email-plan.md`, `supabase/functions/_shared/email/`, `supabase/functions/send-*`, `src/components/admin/AdminEmailTab.tsx`, `email_preferences`, `email_log`, `email_unsubscribe_tokens`, `admin_email_sends`.

## Definition of done

- Test mail passes SPF, DKIM, DMARC and shows one-click unsubscribe.
- First 100 announcements sent with bounce and complaint counts recorded.
- Schedules created and one scheduled run observed in `email_log`.
- Settings page wording no longer says sending is paused.
- `docs/HANDOFF.md` updated.

## Constraints

Never email `ch-persona-*` or internal accounts. Never print the API key. Follow the consent policy in section 4 of the email plan. Stay inside the free quota unless the owner pays for Pro.

## What NOT to do

Do not send from a gmail.com address. Do not use `send-mass-email`. Do not add open or click tracking. Do not send to the 89 unverified addresses.
