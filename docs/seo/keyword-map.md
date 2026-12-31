# Keyword map

One main search intent per page, so pages don't compete for the same searches. Built from Google Search Console
(property `sc-domain:clinicalhours.org`, data Dec 1–3, 2026: 3,088 impressions, 86 clicks, average position 8.5).
Positions are the average for that query over those days.

When you add or retitle a page, check this table first: if another page already owns the search, link to it
instead of competing with it. Update the table when Search Console shows a new cluster.

## Who owns what

| Search intent (examples from Search Console, position) | Owner page | Notes |
|---|---|---|
| Brand: "clinical hours.org" (1.2), "clinicalhours" (3.3), "my clinical hours" (3.4) | `/` | 24 of 86 clicks. Fine as is. |
| "clinical hours" (3.4) | `/` | Generic and brand at once. |
| What clinical experience is: "what are clinical hours" (25.5), "clinical experience definition" (7.7), "clinical experience" (10.5) | `/guides/what-counts-as-clinical-experience` | Opens with a "What are clinical hours?" answer (PR 139). |
| Does X count: "does shadowing / EMT / CNA / scribing / patient transport / clinical research count as clinical hours" (5–10) | `/guides/what-counts-as-clinical-experience` | One FAQ per role (PR 138). Add a FAQ when a new role shows up in Search Console. |
| How many shadowing hours: "how many shadowing hours for med school", "shadowing hours pre med", "shadowing hours" | `/guides/how-many-shadowing-hours-for-medical-school` | New page (2026-12-06). The finding-shadowing guide and the clinical-hours guide link here instead of answering in full. |
| All pre-med hours at once: "premed hours", "pre med hours needed", "what hours do i need for med school" | `/guides/premed-hours` | New hub (2026-12-06). One table of hour types; each row links to the guide that owns it. |
| Finding shadowing: "how to find shadowing", "how to shadow a doctor" | `/guides/how-to-find-physician-shadowing` | Its "how many hours" FAQ points to the shadowing-hours guide. |
| Shadowing vs clinical: "is shadowing clinical experience" (9.9) | `/guides/shadowing-vs-clinical-experience-vs-volunteering` | The what-counts FAQ links here. |
| How to get them: "how to get clinical hours" (12.3), "where can i get clinical hours" (2.5), "where to get clinical hours" (6) | `/guides/how-to-get-clinical-hours` | Was losing to the what-counts guide and `/guides`. Title and description now lead with the phrase; hubs and listings already link to it with that anchor text. |
| How many (med school): "how many clinical hours for med school", "clinical hours for med school" | `/guides/how-many-clinical-hours-for-medical-school` | |
| How many (nursing): "how many clinical hours for nursing school", "required clinical hours for rn" | `/guides/nursing-school-clinical-hours` | New page. Pre-nursing guide links to it. |
| Pre-nursing experience: "do you need to be a CNA for nursing school" | `/guides/clinical-experience-for-pre-nursing-students` | Before-admission experience; the nursing-hours guide covers hours inside the program. |
| PA: "does emt count as clinical hours for pa school" (9.5), "pce" | `/guides/pa-school-patient-care-experience-hours` | what-counts guide answers the role question and links here. |
| Gap year: "medical school gap year jobs" (13.2), "premed gap year jobs" | `/guides/clinical-gap-year` | Title retargeted (PR 139). |
| Hospice: "is hospice volunteering clinical hours" (9.7), "hospice volunteer requirements" | `/guides/hospice-volunteering-for-pre-meds` | |
| Broad, no place named: "clinical volunteering" (16.4), "clinical volunteering near me", "hospital volunteer opportunities" (21.7), "medical volunteer opportunities" (20.7) | `/clinical-volunteering` (national page) | Was only getting brand searches. Title "Hospital & Clinical Volunteering Opportunities by State", heading "Clinical volunteering near you", definition, 12 largest-city links and 4 FAQs; copy shared with the prerender in `src/lib/seo/nationalHubCopy.ts`. |
| Hospital volunteering in a place: "hospital volunteer" (9.8), "volunteer at hospital" (12), "[city] hospital volunteer" | City pages `/clinical-volunteering/<state>/<city>` | Titles say "Hospital & Clinical Volunteering" (PR 139). Google picks the city by searcher location. |
| Hospital volunteer rules: "hospital volunteer requirements", age, background check | `/guides/hospital-volunteer-requirements` | |
| Summer programs | `/guides/summer-hospital-volunteer-programs` | |
| Teens: "hospital volunteering for high school students" | `/guides/hospital-volunteering-for-high-school-students` | |
| A specific place: "mercy hospital volunteer" (12.2), "advent health shadowing" (7.8), "aurora job shadowing" (8.7) | Listing pages `/opportunities/<slug>` | Only listings with their own data are indexable (see `src/lib/seo/indexable.ts`). |
| Logging hours: "how to log clinical hours for med school" (15.7), "how to track…" (18), "how to document…" (25) | `/clinical-hours-tracker` | Was losing to `/tools`. Title, heading, description and FAQs now target logging; copy shared with the prerender in `src/lib/seo/trackerCopy.ts`. |
| Reporting hours on AMCAS: "amcas work and activities hours", 700 characters, most meaningful | `/guides/amcas-work-and-activities-hours` | Retitled to "AMCAS Work & Activities: How to Report Your Clinical Hours" so it stops competing for "log". |

## Gaps to fill next

- **Search volume**: Search Console only shows searches we already appear for. Use Keyword Planner or Ahrefs to find larger terms we don't rank for yet.
