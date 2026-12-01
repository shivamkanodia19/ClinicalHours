# Website link verification

Tool: `scripts/directory/verify-links.ts` (tests: `scripts/directory/verify-links.test.ts`).
Migration: `supabase/migrations/20261203001100_link_verification.sql` (additive; recorded as `20261203001100`).

## What it does
For every `public.opportunities` row with a `website`, one polite GET of the stored website URL (the stored URL, which is
usually a homepage but is sometimes a deep link). The result is written to verification columns only. `website`,
`name`, `description` and `location` are never written, and `updated_at` does not move (the updated_at trigger is
disabled inside each write transaction, same as the taxonomy backfill).

Politeness: User-Agent `ClinicalHoursBot/1.0 (+https://clinicalhours.org; <CRAWLER_CONTACT from .env.local>)`, at most 5
redirects, 10 s timeout per request, 2 MB body cap, no JS, no cookies, at most 1 request per second per host, at most
8 requests in flight (2 and a 3 s per-host gap in the re-check pass). robots.txt is not fetched because only the
single listing URL is requested (and, for a deep-link 404, the site root once). Redirect hops to private, loopback or link-local
addresses are refused. No LLM or paid API is used. Websites are deduplicated, so each distinct URL string is fetched once
and the result is applied to every row that carries that exact string.

## Columns
| column | meaning |
|---|---|
| `link_status` | `ok`, `redirected`, `broken`, `parked`, `blocked`, `timeout` (`unknown` = never checked; legacy `active` still allowed) |
| `link_http_status` | final HTTP status, NULL when the request failed before a response |
| `link_final_url`, `link_final_host` | where the redirect chain ended |
| `link_cross_domain` | final registrable domain (public suffix list via tldts) differs from the stored one |
| `link_parked_reason` | the deterministic marker that fired, e.g. `marker:this domain may be for sale`, `parking_host:hugedomains.com`, `default_page:welcome to nginx!` |
| `link_error` | `dns:ENOTFOUND`, `http_404`, `http_404:root_ok` (deep link dead, site root alive), `tls:CERT_HAS_EXPIRED`, `too_many_redirects`, `botwall:<marker>`, `tls_note:...` (see below), ... |
| `suggested_website` | final URL (query and fragment stripped) after a permanent 301/308 redirect that landed on a different host. Suggestion only. |
| `link_attempts` | 1 = first pass, 2 = fix-up or slow re-check pass |
| `last_verified_at`, `verification_source` | set to the check time and `link_check` only when `verification_source` was NULL or already `link_check` |

## Classification
- `timeout`: no response within 10 s.
- `broken`: DNS failure, connection refused or reset, expired or wrong-host certificate, redirect loop (more than 5
  hops), invalid URL, or HTTP 4xx/5xx other than the blocked set.
- `blocked`: HTTP 401, 403, 406, 429, 999, or a bot-wall page (Cloudflare "Just a moment", Incapsula, DataDome,
  PerimeterX, captcha markers on a small page, or a 5xx with those markers).
- `parked`: final host is a known parking or for-sale host, or the page text contains a for-sale / parked / expired
  marker, or (tiny pages only) a stock server default page ("Welcome to nginx!", "account suspended", "under construction").
- `redirected`: 2xx after a redirect that crossed to a different registrable domain (possible acquisition or rebrand).
  Same-domain redirects (http to https, www, path changes) are `ok`.
- `ok`: everything else with a 2xx.
- A certificate with an incomplete chain (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) works in browsers, so the page is
  re-fetched ignoring certificate validation and classified normally with `link_error = tls_note:...`. Expired or
  wrong-host certificates stay `broken` because browsers show a warning page.
- A 404 on a deep link is `broken` with `link_error = http_404:root_ok` when the site root still answers, so a dead
  listing page can be told apart from a dead domain.

Known limits: JavaScript and meta-refresh redirects are not followed; sites that need a cookie to finish a redirect
loop show as `too_many_redirects`; a 403 from a WAF is `blocked`, not proof the page is fine.

## Running
```
npx tsx scripts/directory/verify-links.ts crawl                  # rows with link_status = 'unknown'
npx tsx scripts/directory/verify-links.ts crawl --pass fixup     # retry tls / conn / other errors and deep-link 404s
npx tsx scripts/directory/verify-links.ts crawl --pass recheck   # slow second look at timeout + blocked
npx tsx scripts/directory/verify-links.ts apply --file .data-src/link-verify/pass1.jsonl   # idempotent re-apply
npx tsx scripts/directory/verify-links.ts report
```
Raw results are kept in `.data-src/link-verify/*.jsonl` (gitignored). Each write batch (300 distinct websites) is one
transaction. Newly imported rows start at `unknown` and are picked up by the next `crawl`.

## Rollback
```sql
UPDATE public.opportunities SET link_status='unknown', link_http_status=NULL, link_final_url=NULL, link_final_host=NULL,
  link_cross_domain=NULL, link_parked_reason=NULL, link_error=NULL, suggested_website=NULL, link_attempts=0,
  last_verified_at=NULL, verification_source=NULL WHERE verification_source='link_check';
```
(disable the updated_at trigger inside the transaction first). The columns and widened constraint can stay.

## Results
Run on 2026-11-30/12-01 against the live table (26,584 rows, 15,791 with a website, 11,051 distinct website strings).

| link_status | rows | distinct websites |
|---|---:|---:|
| unknown (no website) | 10793 | 0 |
| ok | 9231 | 5433 |
| broken | 2352 | 2140 |
| redirected | 1889 | 1499 |
| blocked | 1840 | 1598 |
| timeout | 390 | 303 |
| parked | 89 | 78 |

Passes: first pass 11,051 websites; fix-up pass (tls / connection errors and deep-link 404s) 1,138 websites, of which 1,059 stayed broken, 38 became ok, 22 redirected, 11 timeout, 7 blocked and 1 parked (mostly adding the `root_ok` / `root_*` detail to deep-link 404s); slow re-check of timeout + blocked (2 in flight, 3 s per host) 1,963 websites, of which 35 became ok, 12 redirected, 15 broken and 1,598 stayed blocked, 303 stayed timeout. Cross-domain redirects: 2,496 rows; `suggested_website` is set on 1,940 rows.

Top broken hosts (rows): kindredhealthcare.com 20, chghospitals.com 19, bswhealth.com 18, nvhealthcenters.org 17, iuhealth.org 16, thrive.kaiserpermanente.org 15, carolinashealthcare.org 12, healthcare.ascension.org 12, lifecare-hospitals.com 11, sentara.com 11. These are large systems whose per-location deep links went 404 or loop on cookies (`http_404:root_ok`, `too_many_redirects`), not dead domains.

Hand check of a sample: 7 `dns:ENOTFOUND` hosts re-resolved with `dig` (5 NXDOMAIN / no address, 1 SERVFAIL, 1 NOERROR with no A record), a `parked` row and a `http_404:root_ok` row re-fetched with curl; all matched.

30-row spot-check sample of broken/parked (random, `md5(id)` order):

| name | website | status | detail |
|---|---|---|---|
| Baptist Health - Heber Springs | http://www.baptist-health.com/maps-directions/bhmc-heber-springs | broken | http_404:root_ok |
| Madison County Medical Center | http://www.madisonriveroaks.com | parked | marker:renew this domain |
| Fallbrook Hospital District | http://www.fallbrookhospital.com | broken | conn:UND_ERR_SOCKET |
| Center for Behavioral Medicine | https://dmh.mo.gov/cbm/ | broken | http_404:root_ok |
| Oneida Healthcare Hospital | http://www.oneidahealthcare.org/ | broken | private_address |
| Colmery-O'Neil VA Medical Center | https://www.topeka.va.gov/ | broken | dns:ENOTFOUND |
| Henry Ford Kingswood Hospital | https://www.henryford.com/body.cfm?id=57012 | broken | http_404:root_ok |
| Catawba Hospital | https://www.catawba.dmhmrsas.virginia.gov | broken | conn:ENETUNREACH |
| Municipal Hosp & Granite Manor | http://www.granitefallshealthcare.com | broken | dns:ENOTFOUND |
| Mercy Medical Center - Redding | http://www.mercymercedcares.org/index.htm | broken | http_404:root_ok |
| Saint John Macomb-Oakland Hospital, Warren | http://www.stjohnprovidence.org/macomb/ | broken | conn:ENETUNREACH |
| Access Family Health Services - Tupelo | http://www.accessfamilyhealth.com | broken | http_404 |
| Siu Center for Family Medicine-Springfield | http://siucenterforfamilymedicine.org | broken | dns:ENOTFOUND |
| Perry Point Veterans Affairs Medical Center | https://www.maryland.va.gov/locations/Perry_Point_VA_Medical_Center.asp | broken | dns:ENOTFOUND |
| Community Behavioral Health Hospital | https://www.minnesotahelp.info/Providers/Community_Behavioral_Health_Hospital_CB | broken | http_404:root_404 |
| Davie County Hospital | http://www.daviehospital.org | broken | conn:UND_ERR_SOCKET |
| Natchez Community Hospital | http://www.natchezcommunityhospital.com/default.aspx | broken | http_404:root_dns |
| Memorial Hospital of Gardena | https://mhg.avantihospitals.com/ | broken | tls:CERT_HAS_EXPIRED |
| Rockdale Hospital and Health System | http://www.rockdalemedicalcenter.org | broken | too_many_redirects |
| Carolinas Medical Center - Union | http://www.carolinashealthcare.org/locations/carolinas-healthcare-system-union | broken | http_404:root_ok |
| County of Lincoln - Coastal Healthcare - Newport | http://www.coastalhealthcare.org | broken | dns:ENOTFOUND |
| Carl Vinson Veterans Affairs Medical Center | http://www.dublin.va.gov/ | broken | dns:ENOTFOUND |
| Woodlands Behavioral Center | http://woodlandsbehavioral.com/ | broken | dns:ENOTFOUND |
| Cook Children's Northeast Hospital | http://www.cookchildrens.org/AboutUs/Companies/Pages/NortheastHospital.aspx | broken | http_404:root_ok |
| Mercy Southwest Hospital | http://www.mercybakersfield.org/index.htm | broken | dns:ENOTFOUND |
| Baylor Scott & White Medical Center - Temple | https://www.bswhealth.com/locations/temple | broken | http_404:root_ok |
| Kaiser Permanente Moreno Valley Community Hospital | https://thrive.kaiserpermanente.org/care-near-you/southern-california/riverside- | broken | too_many_redirects |
| Chi Saint Alexius Health Devils Lake | https://www.chistalexiushealth.org/devilslake | broken | http_404:root_ok |
| Kaiser Permanente Orange County – Anaheim Medical Center | https://healthy.kaiserpermanente.org/southern-california/facilities/Orange-Count | broken | too_many_redirects |
| St Vincent Heart Center Of Indiana Llc | http://bestheartcare.com/ | broken | conn:ENETUNREACH |
