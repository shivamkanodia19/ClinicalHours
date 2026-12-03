# Account gate (December 2026)

Owner ask: "make it impossible to view opportunities without an account. Be strategic."

## Decision: an intent gate, not a hard wall

We built a hard wall first (blurred placeholders, locked details, a stripped prerender). We rejected it.

- Almost all traffic is organic search landing on listing and state/city pages. Search is the whole acquisition channel.
- A hard wall means shipping thin listing pages. Google ranks thin pages lower, and AI assistants cite thin pages less. The prerendered HTML is what Google and AI crawlers read. Paywalled-content markup (`isAccessibleForFree`) tells Google the page is gated, but Google still needs crawlable content to rank it.
- Only 8% of sign-ups ever save, and phone visitors bounce at 79% with no sign-ups. A wall in front of a bouncing visitor mostly converts them into a second bounce.

So the directory stays public and crawlable exactly as on main (no change to robots, sitemaps, canonicals, noindex, H1s, titles, meta, JSON-LD or prerendered HTML). An account is asked for at the moment of intent, with the action completed automatically afterwards.

## What needs a free account (signed out)

One sign-up sheet everywhere, opened only by a tap: headline specific to the action ("Create a free account to get the application link for {name}"), three bullets (application link and contact, we tell you when it opens, track every place and hour), Continue with Google, Sign up with email, Sign in, "Free. 10 seconds. No verification."

| Surface | Gate (opens on tap) | Finished automatically after sign-up |
| --- | --- | --- |
| Listing | The direct application page link (button instead of link; the URL is not in the page DOM) | Application page opens in a new tab (toast button if the browser blocks it) |
| Listing | Save, "Save and tell me when it opens", "Ask us to check their site", email reminder, reviews, Q&A, "Find application link" (already needed an account; now one sheet and funnel labels) | Save: existing pending save. Ask to check: existing queued request. Reminder: dialog opens. |
| Search | "Show more places" (page 2 onward) | Next page loads |
| Map (/map and the map on search) | The 4th distinct place card in a session; "Saved only" | The card opens |
| Listing | Nudge after 3 different listings in a session, then every 3 more: small dismissible bottom sheet, after a scroll or 8 seconds | none |
| Listing, phones | One-line sign-up bar while the top of the page is showing, dismissible for the session | none |

Not gated, on purpose: the first page of results, the map and its first 3 cards, listing details, the official website link, phone and email. Those are in today's prerendered HTML and JSON-LD (`telephone`, `sameAs`, the status table and, for confirmed listings, the apply URL), so hiding them in the app would add friction without protecting anything. The direct application URL is also in the prerendered HTML for listings with a confirmed status. Googlebot, and anyone who views source, still sees it there. It is hidden from the live page and the signed-out DOM only.

The status filters ("taking applications now") and distance-sort-by-profile-city mentioned in the brief do not exist as controls in this codebase (search filters are type, state, location; profile-city sort is already signed-in only), so there was nothing to gate. The "See all {n} places" row appears with the "Show more" button.

Nothing opens on page load, nothing covers the main content (Google's intrusive-interstitial rule), and nothing blocks reading.

## Kill switch

`src/lib/accountWall.ts` reads `VITE_ACCOUNT_WALL` (`off` | `intent`, default `intent`). Change the fallback to `"off"` or set the env var at build time. Off removes the application-link gate, the load-more and map-card gates, the nudge and the bar. Save, reminder, review and Q&A still need an account because they cannot work without one.

## Measurement

`trackFeature("wall", "<event>.<surface>.<trigger>")` with events `shown`, `google`, `email`, `signin`, `converted`; surface `listing | search | map | other`; trigger such as `apply_link`, `save`, `see_more`, `map_card`, `meter`, `sticky_bar`. `converted` fires from the sign-up-completed event when a sheet or nudge was shown earlier in the same session. Admin, Growth page, "Account gate" card: by surface and by trigger, last 7 and 30 days.

Known gap: the card reads `get_product_usage`, which only counts events tied to a student account. Anonymous "shown" and tap events are mostly invisible there, so `converted` is reliable and `shown` is not. Conversion shows n/a when sign-ups exceed shown. To fix it, add a small SQL function that counts `tool_used` events with `metadata->>'tool' = 'wall'` by action from `analytics_clean_events` without the student filter (not done here: no DB changes in this PR).

## What to watch

1. Gate shown to sign-up conversion by surface and trigger (needs the SQL above for a true denominator).
2. Bounce rate and time on listing pages (phones especially) before and after: the sticky bar and the 3-listing nudge are the two things that could push people away.
3. Organic clicks and impressions in Search Console for listing pages. Expect no change, since the HTML is unchanged. Core Web Vitals (CLS) on listing pages: the bar is fixed-position and the nudge is a bottom sheet, so there should be none.
4. Sign-ups per day against the prior 4 weeks.

If the nudge or bar hurts bounce, set the mode to off, or remove just `ListingNudges` from `src/pages/OpportunityDetail.tsx`.

## Second step, if the owner still wants a real wall: data access

UI gating does not stop anyone calling the API. The public directory is readable by the anonymous (publishable) key. Restricting it to `authenticated` is a database change and was not made here. What it would touch:

- Tables and views read directly by the browser: `opportunities`, `opportunities_with_ratings`, `questions_with_votes`, reviews. Restrict the `anon` SELECT policies/grants.
- RPCs: `get_opportunities_by_distance`, `tracker_directory_status` / `my_listing_check_state` (listing status), `seo_directory_statuses`, `seo_requirement_slugs`, `request_status_check`, `submit_search_miss`.
- What breaks if `anon` loses access:
  - The prerender (`scripts/prerender-seo.ts`) fetches `opportunities` and the two `seo_*` RPCs with the publishable key at build time. It would need a service-role key in the build environment (server-side only) or it writes nothing.
  - The public MCP connector (`mcp/directory-server`, `/mcp`) uses the anon key and `mcp_search_opportunities` / `mcp_get_opportunity`. It would need its own server-side key, or those two RPCs stay anon-executable.
  - The embed widget (`public/embed.html`, `src/pages/Widget.tsx`) reads build-time static JSON (`/seo-data/states/*.json`, `/seo-data/openings.json`), not the database, so it keeps working, but those files are public by design and contain names, places and statuses. A real wall has to stop publishing them (and `llms-full.txt`, the calendar feed behind /connect, and the sitemaps are in the same position).
  - Sitemap builders run inside the prerender (same key issue). Search engines would still need the pages themselves to be crawlable, which is the SEO conflict from the top of this note.
- Net: a true wall is incompatible with organic search. The realistic hardening is rate limits on the distance RPC and the listing status RPC for anonymous callers, not removing access.
