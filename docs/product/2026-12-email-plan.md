# Email plan: the "we're back" announcement and notification emails

December 2026. Written 2026-12-01 from production data and the vendors' own docs. Nothing has been sent, no provider account exists, and nothing here is scheduled.

## 1. Can we send "from" clinicalhours.org@gmail.com?

**No. Send from an address on a domain we own, and set Reply-To to the Gmail address.**

- Resend (like any email provider) only sends from a domain you have added and verified with DNS records. It cannot verify gmail.com because we do not control its DNS. [Resend: domains](https://resend.com/docs/dashboard/domains/introduction)
- Mail that claims `@gmail.com` but is not sent by Google fails the From-domain alignment check that Gmail and Yahoo require of bulk senders ([Gmail sender guidelines](https://support.google.com/a/answer/81126), [Yahoo sender requirements](https://senders.yahooinc.com/best-practices/)). Google's guidelines also say not to impersonate Gmail From headers and that Gmail will enforce a quarantine policy against it. I checked the live record: `_dmarc.gmail.com` is `v=DMARC1; p=none; sp=quarantine; rua=...`, so the strict policy is not fully on today, but it is the direction, and Resend would refuse the address in the first place.
- With a From on our own domain plus `Reply-To: clinicalhours.org@gmail.com`, students see ClinicalHours, replies land in the Gmail inbox, and SPF, DKIM and DMARC all pass for our own domain.

**Recommended addresses**

- From: `ClinicalHours <hello@updates.clinicalhours.org>` (a sending subdomain; Resend recommends subdomains so marketing mail cannot damage the reputation of the root domain: [Resend: domains](https://resend.com/docs/dashboard/domains/introduction)).
- Reply-To: `clinicalhours.org@gmail.com`.

### What DNS has today (dig, 2026-12-01)

| Record | Result |
|---|---|
| `clinicalhours.org` MX | none, so `support@clinicalhours.org` cannot receive mail today. Replies to it bounce. |
| `clinicalhours.org` TXT | only a `google-site-verification` record. No SPF. |
| `_dmarc.clinicalhours.org` | none. |
| `mail.clinicalhours.org` TXT | a stray DKIM-style public key (`p=MIGf...`) with no matching selector name. Harmless, but unexplained; leave it alone. That is why I suggest `updates.` rather than `mail.` |
| Nameservers | Namecheap (`dns1/dns2.registrar-servers.com`), so records are added in the Namecheap Advanced DNS tab. |
| `www` | CNAME to `cname.vercel-dns.com` (the site). Unaffected. |

Because the root has no MX and no SPF, nothing we add can collide with existing mail setup.

The existing functions send from `support@clinicalhours.org` on the root domain. Once the owner sets `EMAIL_FROM`, they all switch to the new address (see section 5). Until then they keep the old value, which only works if the root domain is also verified in Resend.

## 2. Owner checklist (exact order)

1. Create a Resend account (free plan is enough to start) and create an API key with "Sending access".
2. In Resend, Domains, Add Domain: enter `updates.clinicalhours.org`. Region: US.
3. Resend shows the DNS records; copy them exactly (values come from the dashboard). Expect: a DKIM TXT record at `resend._domainkey.updates`, an SPF TXT record and an MX record on the `send.updates` return-path subdomain. Add them in Namecheap, Domain List, Manage, Advanced DNS. Click Verify in Resend (minutes to a few hours).
4. Add a DMARC record in Namecheap:
   - Host `_dmarc`, type TXT, value `v=DMARC1; p=none; rua=mailto:clinicalhours.org@gmail.com;`
   - `p=none` only monitors. After a few weeks of reports showing everything passes, change to `p=quarantine`, later `p=reject` ([Resend: DMARC](https://resend.com/docs/dashboard/domains/dmarc)). Reports are XML attachments to that Gmail inbox; expect a few a day.
5. Decide the mailing address that goes in the footer of announcement mail (CAN-SPAM requires a valid physical postal address in commercial email; a PO box or registered-agent address is fine). **I do not have one; the owner must supply it.**
6. Set the secrets:
   ```
   supabase secrets set RESEND_API_KEY=re_xxx \
     EMAIL_FROM="ClinicalHours <hello@updates.clinicalhours.org>" \
     EMAIL_REPLY_TO="clinicalhours.org@gmail.com" \
     EMAIL_POSTAL_ADDRESS="<street, city, state zip>" \
     --project-ref txtzthvqbmcfciujrbpk
   ```
   `CRON_SECRET` is **not set today** (`supabase secrets list` shows only `CRAWLER_CONTACT` and `SUPABASE_*`). `send-reminders` is retired, so nothing reuses it, and the scheduled functions reject every call without it (`requireCron` in `supabase/functions/_shared/email/server.ts`). Generate a new random value and set it with the others (`supabase secrets set CRON_SECRET=<new value>`, never in chat or git). Follow `docs/briefs/email-go-live.md` for the order, and keep the dry run first.
7. Apply the migration `20261211000100_email_system.sql`, then deploy: `send-announcement`, `send-notifications`, `email-unsubscribe`, `email-status`, `send-verification-email` (restyled) and the five functions whose From line changed (`notify-application-status`, `send-contact-email`, `send-password-reset`, `send-reminders`, `submit-position-application`).
8. Admin, Ops tools, Email tab: check the setup list is all green, preview each template, click "Send test to me", and check it in Gmail. Use "Show original" to confirm SPF, DKIM and DMARC all say PASS, and that Gmail shows an Unsubscribe link at the top.
9. Run "Dry run", read the counts, then send the first 100 (see warm-up below).
10. Later, when happy: schedule `send-notifications` (SQL in the file header of `supabase/functions/send-notifications/index.ts`). Not scheduled by this PR.

## 3. Rules that apply to us

| Rule | Source | What we do |
|---|---|---|
| SPF + DKIM + DMARC, From domain aligned with the DKIM/SPF domain | [Gmail](https://support.google.com/a/answer/81126), [Yahoo](https://senders.yahooinc.com/best-practices/) | Resend signs DKIM for our subdomain; From is on that same subdomain, so it aligns. DMARC starts at `p=none`. |
| One-click unsubscribe: `List-Unsubscribe` (one HTTPS URL) and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, signed by DKIM | [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058) | Every non-transactional email carries both. The URL is the `email-unsubscribe` function, which accepts the cookie-less POST and does not redirect it. Resend's DKIM signature covers custom headers (verify in "Show original" on the first test). |
| Visible unsubscribe link in the body; honour within 2 days | Gmail, Yahoo | Footer link to `/unsubscribe?token=...` (needs one click so link scanners cannot unsubscribe people). Honoured instantly. |
| Spam rate under 0.3% (aim for under 0.1%) | Gmail, Yahoo | Only mail people expect, one-click unsubscribe, small first batches. Watch Google Postmaster Tools (add `updates.clinicalhours.org`; free). |
| Physical postal address in commercial email | CAN-SPAM (US) | Footer prints `EMAIL_POSTAL_ADDRESS`. The announcement send refuses to run until it is set. |
| Bulk-sender status starts at 5,000 messages a day to Gmail | Gmail | We are far below it, but we follow the rules anyway; they are cheap. |

### Warm-up and the first send

A brand-new sending domain has no reputation, and sudden volume looks like spam. The audience is **about 994 verified accounts** (about 830 on gmail.com addresses). Recommendation: send in batches over several days, most recently active first (the sender already orders by last sign-in): 100 on day 1, 100 on day 2 (check spam placement and bounces first), then 200 a day, finishing around day 6 to 8. On the free plan this is forced anyway (next section). Stop and investigate if bounces exceed about 2% or anyone reports spam.

### Resend free-tier limits (checked 2026-12-01)

- 100 emails per day, 3,000 per month, 3 domains. The day resets at midnight UTC. Over the limit, the API returns 429 `daily_quota_exceeded`; nothing is queued. [Limits](https://resend.com/docs/knowledge-base/resend-sending-limits)
- 10 API requests per second by default; the batch API sends up to 100 emails per request, no attachments. [Batch API](https://resend.com/docs/api-reference/emails/send-batch-emails), [pricing](https://resend.com/pricing)
- Pro is $20/month for 50,000 emails with no daily limit.
- Effect: the group email (about 994) takes **10 days** on free (100 a day), or one afternoon on one month of Pro. Because the first sends should be small anyway, free is workable; paying $20 for one month is the owner's call if speed matters. Notifications are tiny volume (a few a day) but share the same 100 a day, so do not schedule them while the announcement is still draining.
- The sender stops cleanly at the quota error, releases those recipients, and the next run picks up exactly where it stopped.

### Keeping out of spam and Promotions

- Plain wording, a real plain-text part in every email, one button, few links (no URL shorteners, no tracking redirects), no image-only mail (the templates use no images at all), no ALL CAPS or "FREE!!!" subjects.
- Same From name and address every time. Reply-To is a real, monitored inbox.
- Tracking (open and click) off for now; it rewrites links and can hurt placement.
- Gmail may still file the first announcement under Promotions. That is normal and not spam; do not fight it with tricks.
- Separate transactional from marketing: verification, password reset and application-status mail are transactional (no unsubscribe, sent as soon as triggered). The announcement, digest and openings emails are subscription mail. Today both use one sending subdomain; if volume grows, give transactional mail its own (e.g. `auth.clinicalhours.org`).

## 4. Consent: who may be emailed

Production counts, 2026-12-01 (read-only SQL):

| Group | Count |
|---|---|
| Accounts | 1,097 |
| Signed up with Google | 773 (all verified) |
| Email sign-ups verified through our own flow | 236 |
| Email sign-ups never verified (`profiles.email_verified = false`) | 89 (69 after removing internal accounts) |
| Internal, staff, test and hospital accounts (`is_internal_user`) | 35 |
| **Verified, non-internal accounts (announcement audience)** | **994** |
| Active in the last 90 days | 314 |
| Signed up in the last 60 days | 254 |
| Ticked the sign-up checkbox "email me updates" (`profiles.email_opt_in`) | 157 (114 verified and non-internal) |
| Accounts that ever got an email from the admin tool | 0 (`admin_email_sends` is empty) |

Where consent was collected: the sign-up form has an unchecked "email me" checkbox (`Auth.tsx`, stored as `profiles.email_opt_in`, default false), and Settings, Emails had one toggle with the same flag. There was no per-type choice, and `email_unsubscribe_tokens` already exists for 1,076 accounts.

Note on verification: `auth.users.email_confirmed_at` is set for nearly everyone (confirmation is effectively off), so it is not a usable signal. The app's own flag, `profiles.email_verified`, is. Sending to the 89 never-verified addresses risks bounces from typos, which hurts a new domain, so the audience excludes them. They can be added after they verify.

**Recommended policy (the owner decides)**

1. **One-time "we're back" service announcement to all 994 verified accounts**, regardless of the old checkbox. Defensible: they have an account, the site was down, it is a service notice, it contains a working unsubscribe and carries no promotion. It is also the main way to bring users back, so excluding the 880 who never ticked the box would defeat the purpose. The risk is a few spam reports from people who forgot they signed up, which is why we start at 100 a day and watch. The stricter alternative is the 114 who opted in (low impact, zero complaint risk).
2. **Reminders** (follow-up dates and deadlines they set themselves): on by default. They only fire because the student entered a date, and it is the feature's point. Easy to switch off.
3. **Weekly summary** and **new places near you**: off by default; students opt in in Settings. People who ticked the old checkbox are carried over to "new places near you" (the migration backfills them), and the old flag follows that switch.
4. **Product news** (announcements): on by default but rare; this is the toggle the announcement respects.
5. One-click or link unsubscribe turns everything off. Account and security mail is never affected.
6. Asking for verification: turning a switch on shows an inline "confirm your email" prompt for unverified email sign-ups; Google users are already verified (per the user-flow plan).

## 5. What existed and what this PR adds

**Existing, found in the inventory**

| Function | Provider | Status |
|---|---|---|
| `send-verification-email`, `send-password-reset`, `send-contact-email`, `notify-application-status`, `send-reminders`, `submit-position-application` | Resend, hardcoded `support@clinicalhours.org` | Live paths, but fail until a key exists. From line now reads `EMAIL_FROM` (falls back to the old address) and Reply-To reads `EMAIL_REPLY_TO`. Verification email now uses the new layout. |
| `send-mass-email` | Resend batch | Complete admin tool (preview, test, send, audiences, `admin_email_sends`). Superseded by `send-announcement`; it has no dedupe, no one-click header and no per-type preferences. Safe to delete along with the "Send Mass Email" section of `AdminToolsTab` after the new path is tested. Left untouched. |
| `send-clinic-bulk-email`, `send-hospital-applicant-email`, `send-position-interview-invites`, `send-approved-campaign`, `hospital-review` | Resend or the hospital's own Gmail | Hospital-side features. Untouched. `send-approved-campaign` sends from `noreply@clinicalhours.com` (note `.com`, not `.org`; likely dead or wrong). |
| `bcs-email-autoresponder` | Gmail API + Resend | One-off for a single hospital. Untouched. |
| `send-reminders` | Resend | Reads the `reminders` table, which has 0 rows and no UI that writes to it. The "Set Reminder" dialog only downloads a calendar file. Dead in practice; `send-notifications` replaces it. |
| `cleanup-unverified-users` | none | Not email, but dangerous (see the user-flows doc). |
| `/unsubscribe` page, `email_unsubscribe(token)` RPC, `email_unsubscribe_tokens` | | Reused, not duplicated. |

**Added**

- Migration `20261211000100_email_system.sql`: `email_preferences`, `email_log`, audience and claim functions, and `email_unsubscribe` now also sets `unsubscribed_all`. One deliberate deviation from the brief: no second token column; the existing `email_unsubscribe_tokens` table is the token source.
- `supabase/functions/_shared/email/`: `config`, `types`, `links`, `layout` (table-based, 600px, inline styles, dark mode, no images or web fonts), `templates` (back-online announcement, custom announcement, reminder, digest, openings, verification), `policy` (eligibility, dedupe keys, digest math), `compose`, `send` (Resend REST, batching, pacing, never throws, no-op when unconfigured), `server` (guards, logged sending).
- Functions: `send-announcement` (admin, dry run, `test_to`, per-run limit, resumable), `send-notifications` (cron secret; daily reminders, weekly digest and openings), `email-unsubscribe` (public RFC 8058 POST; GET redirects to the site page, because Supabase serves function HTML as plain text), `email-status` (admin; setup booleans, audience counts, template previews).
- UI: Settings, Emails now has four switches; Admin, Ops tools has an Email tab.
- The "we're back" copy is the `BACK_ONLINE` constant at the top of `templates.ts`. It claims "your account and saved places are still there"; confirm that is true before sending.

## 6. Not tested

Everything that touches a real provider or the live database: no email has been sent, the migration has not been applied (so the SQL functions are unexecuted), and the functions are not deployed. Covered by tests: rendering, escaping, headers, audience rules, dedupe keys, digest math, batching and quota handling with a mocked `fetch` (`src/lib/email/email.test.ts`). The Deno functions type-check with `deno check`. First real test should be "Send test to me", then a dry run, then 100.
