/**
 * Build-time SEO prerender. Runs after `vite build` (see package.json "build").
 *
 * Writes into dist/:
 *   - app-shell.html                 untouched SPA shell (vercel.json rewrites unknown routes to it)
 *   - index.html                     home page with route-specific head + lean static content
 *   - opportunities/<slug>.html      one per opportunity (served at /opportunities/<slug> via cleanUrls)
 *   - clinical-volunteering.html, clinical-volunteering/<state>.html, .../<state>/<city>.html
 *   - guides.html, guides/<slug>.html, clinical-hours-tracker.html, tools.html, data.html, opportunities.html
 *   - sitemap.xml (index), sitemap-pages.xml, sitemap-locations.xml, sitemap-opportunities-N.xml
 *   - llms-full.txt, seo-data/summary.json, seo-data/states/<slug>.json (read by the client hubs)
 *
 * Static HTML sits inside <div id="root"> and is replaced by React on load (createRoot, not hydrate).
 * Head tags carry data-rh="true" so react-helmet-async replaces rather than duplicates them.
 *
 * Env: VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY (process.env, then .env* files).
 * Without them only data-free pages are written. The script never fails the build: every
 * step is wrapped, errors are logged, and the process exits 0.
 *
 * Flags: --out <dir> (default dist), --limit <n> (cap opportunities, for dry runs), --offline (skip fetch).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnv, isPlaceholder } from "./lib/env";
import { esc, jsonForScript, truncate, xmlEsc } from "./lib/html";
import { fetchWithRetry } from "./lib/http";

import { SITE_URL, SITE_NAME, DEFAULT_OG_IMAGE, HOME_LAST_UPDATED, absoluteUrl } from "../src/lib/site";
import {
  aggregate,
  typeBreakdown,
  CITY_MIN_LISTINGS,
  type Aggregated,
  type DatasetSummary,
  type LiteOpportunity,
  type StateDetail,
} from "../src/lib/seo/aggregate";
import {
  organizationJsonLd,
  websiteJsonLd,
  breadcrumbJsonLd,
  faqJsonLd,
  itemListJsonLd,
  collectionPageJsonLd,
  articleJsonLd,
  datasetJsonLd,
  OPPORTUNITY_TYPE_LABEL,
  OPPORTUNITY_TYPE_PLURAL,
  type Crumb,
  type Faq,
} from "../src/lib/seo/jsonld";
import {
  stateTitle,
  stateDescription,
  stateIntro,
  stateFaqs,
  cityTitle,
  cityDescription,
  cityIntro,
  cityFaqs,
} from "../src/lib/seo/hubCopy";
import { parseGuide, formatGuideDate, type Guide } from "../src/lib/seo/guides";
import { renderGuideMarkdown } from "../src/lib/seo/markdown";
import { isImportLocation, placeLabel } from "../src/lib/seo/location";
import { NATIONAL_FAQS, NATIONAL_HEADING, NATIONAL_INTRO, NATIONAL_TITLE, nationalDescription, topCities } from "../src/lib/seo/nationalHubCopy";
import { TRACKER_DESCRIPTION, TRACKER_FAQ, TRACKER_HEADING, TRACKER_SESSION_FIELDS, TRACKER_TITLE } from "../src/lib/seo/trackerCopy";
import { INDEXABLE_LISTINGS_PATH, isIndexableListing } from "../src/lib/seo/indexable";
import { groupByState, openSearchHref, openSearchLabel, splitOpenings, teenNote } from "../src/lib/seo/openings";
import type { UsState } from "../src/lib/seo/usStates";
import {
  STATUS_LABEL,
  programLabel,
  longDate,
  statusSentence,
  hubStatusSummary,
  STATUS_ORDER,
  type ItemStatus,
} from "../src/lib/seo/hubStatus";
import { OPEN_PLACES_PATH, listingAbout, openNearby, openNearbyHeading, typeGuide, type OpenPlace } from "../src/lib/seo/listingCopy";

/** Never print an internal import label ("Batch CSV 5 (Raghav)") in public text. */
const publicLoc = (v: string | null | undefined): string => (isImportLocation(v) ? "" : (v ?? "").trim());

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const OUT = resolve(ROOT, arg("out") ?? "dist");
const LIMIT = arg("limit") ? Math.max(1, Number(arg("limit"))) : undefined;
const OFFLINE = argv.includes("--offline");
const MAX_OUTPUT_BYTES = 150 * 1024 * 1024;
const SITEMAP_CHUNK = 40_000;
const STATE_LIST_LIMIT = 60;
const CITY_LIST_LIMIT = 100; // city pages list at most this many sites (the rest stay one click away in search)
const SIZE_RESERVE_BYTES = 5 * 1024 * 1024; // headroom for sitemaps, llms-full.txt and seo-data written after the opportunity pages
const fmt = (n: number) => n.toLocaleString("en-US");
const today = new Date().toISOString().slice(0, 10);

const log = (...a: unknown[]) => console.log("[prerender-seo]", ...a);
const warn = (...a: unknown[]) => console.warn("[prerender-seo] WARN", ...a);

let bytesWritten = 0;
let filesWritten = 0;
function write(rel: string, content: string): void {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
  bytesWritten += Buffer.byteLength(content);
  filesWritten++;
}

/* ── Template ──────────────────────────────────────────────────────── */

interface Template {
  before: string; // up to and including <head> content before seo block
  after: string; // between seo block end and root
  rootOpen: string;
  tail: string; // after root
}

function loadTemplate(): Template | null {
  const candidates = [join(OUT, "app-shell.html"), join(OUT, "index.html"), join(ROOT, "dist", "index.html"), join(ROOT, "index.html")];
  const src = candidates.find((p) => existsSync(p));
  if (!src) return null;
  let html = readFileSync(src, "utf8");
  // Always keep an untouched SPA shell for non-prerendered routes.
  if (!existsSync(join(OUT, "app-shell.html"))) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, "app-shell.html"), html);
  }
  const start = html.indexOf("<!--seo:start-->");
  const end = html.indexOf("<!--seo:end-->");
  if (start >= 0 && end > start) {
    html = html.slice(0, start) + "<!--SEO-->" + html.slice(end + "<!--seo:end-->".length);
  } else {
    html = html.replace(/<title>[\s\S]*?<\/title>/, "").replace("</head>", "<!--SEO-->\n</head>");
  }
  // Drop authoring comments (they would be repeated in ~10k files).
  html = html.replace(/<!--(?!SEO-->)[\s\S]*?-->\s*/g, "");
  // Collapse indentation and blank lines (repeated in every page).
  html = html.replace(/\n[ \t]+/g, "\n").replace(/\n{2,}/g, "\n");
  const rootMatch = html.match(/<div id="root"([^>]*)><\/div>/);
  if (!rootMatch || rootMatch.index === undefined) return null;
  const seoIdx = html.indexOf("<!--SEO-->");
  return {
    before: html.slice(0, seoIdx),
    after: html.slice(seoIdx + "<!--SEO-->".length, rootMatch.index),
    rootOpen: `<div id="root"${rootMatch[1]}>`,
    tail: html.slice(rootMatch.index + rootMatch[0].length),
  };
}

/** Minimal styling for the static fallback (visible only until React mounts or without JS). */
const STATIC_CSS_FILE = "static-fallback.css";
const STATIC_CSS_TEXT = `body{background:#faf8f5}.pr{max-width:46rem;margin:0 auto;padding:6rem 1rem 4rem;color:#1b202c;font:16px/1.6 "Hanken Grotesk Variable",system-ui,Arial,sans-serif}.pr h1{color:#1b202c;font:500 2.25rem/1.1 "Fraunces Variable",Georgia,serif;margin:0 0 1rem;letter-spacing:-.022em}.pr h2{color:#1b202c;font:500 1.75rem/1.15 "Fraunces Variable",Georgia,serif;margin:2rem 0 .5rem;letter-spacing:-.02em}.pr h3{font-size:1.0625rem;font-weight:600;margin:1.5rem 0 .25rem}.pr a{color:#8d3d35;text-decoration:underline;text-underline-offset:.16em}.pr ul{padding-left:1.25rem}.pr dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem}.pr dt{color:#5c6270;font-weight:600}.pr dd{margin:0}.pr nav{font-size:.8125rem;color:#5c6270;margin-bottom:1rem}.pr table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}.pr td,.pr th{border-bottom:1px solid #e3ded9;padding:.4rem;text-align:left}.pr th{background:#f3f0ec;color:#5c6270;font-weight:500}@media (prefers-color-scheme:dark){body{background:#13151b}.pr,.pr h1,.pr h2{color:#f1eee9}.pr a{color:#e1968e}.pr dt,.pr nav{color:#a0a5b1}.pr td,.pr th{border-color:#2d3139}.pr th{background:#0f1115;color:#a0a5b1}}`;
// The fallback stylesheet is one shared file (it was inlined into every page, ~1.5 KB x ~25k pages). Only the rule that hides
// the static copy when JS runs stays inline so it never flashes before React mounts.
const STATIC_CSS = `<link rel="stylesheet" href="/${STATIC_CSS_FILE}" /><style>.js .pr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}</style>`;
// When JS runs, hide the static fallback immediately so users never see it flash before React mounts;
// crawlers that do not execute JS still get the full HTML.
const JS_FLAG = `<script>document.documentElement.classList.add("js")</script>`;

interface PageSpec {
  path: string;
  title: string; // full <title>
  description: string;
  jsonLd?: Array<Record<string, unknown>>;
  type?: "website" | "article";
  body: string;
  /** noindex, follow: page renders and passes links but stays out of the index (and the sitemap). */
  noindex?: boolean;
}

function renderPage(t: Template, p: PageSpec): string {
  const canonical = absoluteUrl(p.path);
  const desc = truncate(p.description, 300);
  const rh = 'data-rh="true"';
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(desc)}" ${rh} />`,
    `<link rel="canonical" href="${esc(canonical)}" ${rh} />`,
    `<meta name="robots" content="${p.noindex ? "noindex, follow" : "index, follow, max-image-preview:large"}" ${rh} />`,
    `<meta property="og:site_name" content="${SITE_NAME}" ${rh} />`,
    `<meta property="og:type" content="${p.type ?? "website"}" ${rh} />`,
    `<meta property="og:title" content="${esc(p.title)}" ${rh} />`,
    `<meta property="og:description" content="${esc(desc)}" ${rh} />`,
    `<meta property="og:url" content="${esc(canonical)}" ${rh} />`,
    `<meta property="og:image" content="${DEFAULT_OG_IMAGE}" ${rh} />`,
    // twitter:title/description/image are omitted on purpose: X falls back to the og:* tags, and they cost ~0.5 KB x ~25k pages.
    `<meta name="twitter:card" content="summary_large_image" ${rh} />`,
    ...(p.jsonLd ?? []).map((o) => `<script type="application/ld+json" ${rh}>${jsonForScript(o)}</script>`),
    JS_FLAG,
    STATIC_CSS,
  ].join("\n    ");
  return `${t.before}${head}\n    ${t.after}${t.rootOpen}<main class="pr">${p.body}</main></div>${t.tail}`;
}

const withBrand = (title: string) => `${title} | ${SITE_NAME}`;
const a = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`;
const crumbsHtml = (c: Crumb[]) =>
  `<nav aria-label="Breadcrumb">${c.map((x, i) => (i === c.length - 1 ? esc(x.name) : a(x.path, x.name))).join(" › ")}</nav>`;
const faqsHtml = (faqs: Faq[]) =>
  faqs.length ? `<h2>Frequently asked questions</h2>${faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}` : "";

/* ── Data ──────────────────────────────────────────────────────────── */

interface FullOpportunity extends LiteOpportunity {
  description: string | null;
  phone: string | null;
  hours_required: string | null;
  requirements: string[] | null;
  updated_at: string | null;
  import_batch?: string | null;
}

const OPP_SELECT =
  "id,slug,name,type,location,address,latitude,longitude,website,phone,description,hours_required,requirements,updated_at,import_batch";

async function fetchAll<T>(base: string, key: string, table: string, select: string, cap?: number): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let offset = 0; offset < 100_000; offset += page) {
    const lim = cap ? Math.min(page, cap - out.length) : page;
    if (lim <= 0) break;
    const url = `${base}/rest/v1/${table}?select=${select}&order=id.asc&limit=${lim}&offset=${offset}`;
    const res = await fetchWithRetry(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
    });
    const batch = (await res.json()) as T[];
    out.push(...batch);
    if (batch.length < lim) break;
  }
  return out;
}

/** Confirmed application status for one directory listing (public.seo_directory_statuses). */
interface DirStatus {
  program: string;
  status: "accepting" | "rolling" | "opening_soon" | "closed";
  opens_on?: string;
  closes_on?: string;
  checked_on?: string;
  apply_url?: string;
}

interface Data {
  opps: FullOpportunity[];
  agg: Aggregated;
  ratings: Map<string, { count: number; avg: number }>;
  statuses: Map<string, DirStatus>;
  /** Slugs whose listing pages may be indexed (src/lib/seo/indexable.ts). null = status fetch failed: index every listing. */
  confirmed: Set<string> | null;
}

async function loadData(): Promise<Data | null> {
  if (OFFLINE) {
    warn("--offline: skipping data fetch; only data-free pages are written.");
    return null;
  }
  const env = loadEnv(ROOT);
  const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY;
  if (isPlaceholder(url) || isPlaceholder(key)) {
    warn("VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY missing; only data-free pages are written.");
    return null;
  }
  try {
    const opps = await fetchAll<FullOpportunity>(url!, key!, "opportunities", OPP_SELECT, LIMIT);
    for (const o of opps) {
      o.latitude = o.latitude === null ? null : Number(o.latitude);
      o.longitude = o.longitude === null ? null : Number(o.longitude);
    }
    log(`fetched ${fmt(opps.length)} opportunities`);
    const ratings = new Map<string, { count: number; avg: number }>();
    try {
      const reviews = await fetchAll<{ opportunity_id: string; rating: number | string | null }>(
        url!,
        key!,
        "reviews",
        "opportunity_id,rating",
      );
      const sums = new Map<string, { n: number; s: number }>();
      for (const r of reviews) {
        const v = Number(r.rating);
        if (!r.opportunity_id || !Number.isFinite(v)) continue;
        const c = sums.get(r.opportunity_id) ?? { n: 0, s: 0 };
        c.n++;
        c.s += v;
        sums.set(r.opportunity_id, c);
      }
      for (const [id, c] of sums) ratings.set(id, { count: c.n, avg: c.s / c.n });
      log(`fetched ${fmt(reviews.length)} reviews`);
    } catch (e) {
      warn("reviews fetch failed (continuing without ratings):", (e as Error).message);
    }
    const statuses = new Map<string, DirStatus>();
    let statusesOk = false;
    try {
      const res = await fetchWithRetry(`${url}/rest/v1/rpc/seo_directory_statuses`, {
        method: "POST",
        headers: { apikey: key!, Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
        body: "{}",
      });
      const obj = (await res.json()) as Record<string, DirStatus>;
      for (const [slug, v] of Object.entries(obj ?? {})) if (v && STATUS_LABEL[v.status]) statuses.set(slug, v);
      statusesOk = true;
      log(`fetched ${fmt(statuses.size)} application statuses`);
    } catch (e) {
      warn("status fetch failed (continuing without statuses; every listing stays indexable):", (e as Error).message);
    }
    // Indexable = confirmed status (same set the page shows) + crawler-extracted requirements.
    let confirmed: Set<string> | null = null;
    if (statusesOk) {
      confirmed = new Set(statuses.keys());
      try {
        const res = await fetchWithRetry(`${url}/rest/v1/rpc/seo_requirement_slugs`, {
          method: "POST",
          headers: { apikey: key!, Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
          body: "{}",
        });
        const body: unknown = await res.json();
        if (!Array.isArray(body)) throw new Error("expected a JSON array");
        for (const slug of body as string[]) confirmed.add(slug);
        log(`fetched ${fmt(body.length)} listings with crawler requirements; ${fmt(confirmed.size)} indexable by status or requirements`);
      } catch (e) {
        warn("seo_requirement_slugs failed (indexing by status only):", (e as Error).message);
      }
    }
    return { opps, agg: aggregate(opps), ratings, statuses, confirmed };
  } catch (e) {
    warn("opportunity fetch failed; only data-free pages are written:", (e as Error).message);
    return null;
  }
}

/* ── Guides ────────────────────────────────────────────────────────── */

function loadGuides(): Guide[] {
  const dir = join(ROOT, "src", "content", "guides");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseGuide(readFileSync(join(dir, f), "utf8"), f.replace(/\.md$/, "")))
    .sort((x, y) => x.title.localeCompare(y.title));
}

/* ── Page builders ─────────────────────────────────────────────────── */

const GUIDES_TITLE = "Guides for Pre-Med, Pre-PA & Pre-Nursing Students";
const GUIDES_DESC =
  "Straight answers on clinical hours: how many you need, what counts, scribe vs EMT vs CNA, shadowing, PA patient care hours, AMCAS Work & Activities and more.";
const TRACKER_DESC = TRACKER_DESCRIPTION;
const TOOLS_DESC =
  "Free tools for pre-med, pre-PA and pre-nursing students: find clinical opportunities, track clinical hours, export for AMCAS and estimate application costs. Premium adds AMCAS, competency and secondary-essay writing tools.";

function guideLinksHtml(guides: Guide[], n = 6): string {
  return `<ul>${guides
    .slice(0, n)
    .map((g) => `<li>${a(`/guides/${g.slug}`, g.title)}</li>`)
    .join("")}</ul>`;
}

/** Mirrors the FAQ on src/pages/Home.tsx. Keep the two in sync. No numbers here: counts come from data. */
const HOME_FAQS: Faq[] = [
  {
    q: "What is ClinicalHours?",
    a: "ClinicalHours is a free website for pre-med, pre-PA and pre-nursing students. It lists hospitals, clinics, hospices and EMT programs across the United States, shows how to apply to volunteer, and lets you log clinical hours and journal entries in one place for your AMCAS or CASPA application.",
  },
  {
    q: "How do I find clinical volunteering near me?",
    a: "Search your city or ZIP on ClinicalHours. Add your city, ZIP code or location and results sort by distance; otherwise they are A to Z. Each one shows whether, clinic or hospice is taking volunteers. Open a listing to see the application link, then save it to your tracker. You do not need an account to search.",
  },
  {
    q: "Does ClinicalHours show if a hospital is accepting volunteers?",
    a: "Yes, where we can find it. A crawler reads each hospital's own volunteer page and records a status such as accepting, rolling or opening soon, with the date it was last checked. Programs change often, so confirm on the hospital's own site before you apply.",
  },
  {
    q: "What counts as clinical experience for pre-med, pre-PA and pre-nursing students?",
    a: "Clinical experience is time spent in a healthcare setting where you interact with patients or watch care happen up close. That includes hospital and hospice volunteering, scribing, EMT or CNA work, medical assistant roles and physician shadowing. Admissions committees want to see that you understand what patient care involves.",
  },
  {
    q: "How many clinical hours do I need?",
    a: "There is no official minimum for most medical schools, and many successful applicants report a few hundred hours gathered steadily over time. PA programs usually set explicit patient-care hour requirements, which range from none to a couple of thousand hours. Check each program you are applying to.",
  },
  {
    q: "Is ClinicalHours free?",
    a: "Yes. Searching every listing, the map, saving opportunities, tracking applications, logging hours and exporting them for AMCAS are free. An optional Premium plan adds AI writing tools such as the AMCAS description writer.",
  },
  {
    q: "Do I need an account to search?",
    a: "No. You can search and browse every opportunity without signing up. A free account lets you save opportunities, track application status, log hours and leave reviews for other students.",
  },
  {
    q: "Can I track my hours and export them for my application?",
    a: "Yes. The hour tracker keeps each experience with dates, hours, contact and notes. It exports everything in a format that maps to the AMCAS Work & Activities section, so you are not digging through old notes when applications open.",
  },
  {
    q: "Does ClinicalHours work with ChatGPT and Claude?",
    a: "Yes. A free connector lets you ask Claude or ChatGPT questions like which hospitals near you are taking volunteers. Answers come from the same directory, with each program's application status and the date it was checked. The connect page has setup steps for both.",
  },
  {
    q: "How accurate are the listings?",
    a: "Listings are built from public information about hospitals, clinics, hospices and EMT programs, and student reviews add first-hand detail. Volunteer programs change often, so confirm details with the site before applying. If something is out of date, tell us from any listing and we will fix it.",
  },
];

function homePage(s: DatasetSummary | null, guides: Guide[]): PageSpec {
  const total = s ? fmt(s.total) : "thousands of";
  const states = s
    ? `<h2>Clinical volunteering by state</h2><ul>${s.states
        .slice(0, 20)
        .map((st) => `<li>${a(`/clinical-volunteering/${st.slug}`, st.name)} (${fmt(st.count)})</li>`)
        .join("")}</ul><p>${a("/clinical-volunteering", "See all states")}</p>`
    : `<p>${a("/clinical-volunteering", "Browse clinical volunteering by state")}</p>`;
  const listings = s ? `${esc(total)} listings` : "Listings";
  return {
    path: "/",
    title: "ClinicalHours: Find clinical volunteering and shadowing near you",
    description:
      `Search ${total} hospitals, clinics, hospices and EMT programs for clinical volunteering, shadowing and clinical hours, with live volunteer application status. Free for pre-med, pre-PA and pre-nursing students.`,
    jsonLd: [organizationJsonLd(), websiteJsonLd(), faqJsonLd(HOME_FAQS)],
    body: `<h1>Find clinical volunteering near you. Track every hour.</h1>
<p>A free directory of ${esc(total)} hospitals, clinics and hospices, with application links and live volunteer status. For pre-med, pre-PA and pre-nursing students.</p>
<p>${a(OPENINGS_PATH, "Hospitals accepting volunteers now")} · ${a("/opportunities", "Search opportunities")} · ${a("/clinical-hours-tracker", "Free clinical hours tracker")} · ${a("/guides", "Guides")} · ${a("/data", "The data")} · ${a("/connect", "Use it in Claude or ChatGPT")}</p>
<h2>What is ClinicalHours?</h2>
<p>${esc(HOME_FAQS[0].a)}</p>
<p><strong>Clinical hours</strong> are time you spend in a healthcare setting around patients, such as volunteering, scribing, EMT or CNA work, or shadowing.</p>
<ul><li>${listings} in 50 states and DC</li><li>Free to search, save and log hours</li><li>Optional Premium adds AI writing tools</li></ul>
${states}
<h2>Guides</h2>${guideLinksHtml(guides, 8)}
<h2>Free tools</h2><ul><li>${a("/clinical-hours-tracker", "Clinical hours tracker")}</li><li>${a("/opportunities", "Opportunity search")}</li><li>${a("/map", "Opportunity map")}</li><li>${a("/costs", "Application cost calculator")}</li></ul>
${faqsHtml(HOME_FAQS)}
<p>Last updated ${esc(HOME_LAST_UPDATED)}. ${a("/connect", "Use ClinicalHours in Claude or ChatGPT")}.</p>`,
  };
}

function opportunitiesIndexPage(s: DatasetSummary | null): PageSpec {
  return {
    path: "/opportunities",
    title: withBrand("Find clinical volunteering & shadowing opportunities"),
    description: `Search ${s ? fmt(s.total) : "thousands of"} hospitals, clinics, hospices and EMT programs that accept pre-med, pre-PA and pre-nursing volunteers. Filter by type, state and distance. Free.`,
    jsonLd: [breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Opportunities", path: "/opportunities" }])],
    body: `<h1>Find clinical volunteering and shadowing opportunities</h1>
<p>Search ${s ? fmt(s.total) : "thousands of"} hospitals, clinics, hospices and EMT programs. Filter by type, state and distance from your address.</p>
${s ? `<ul>${s.states.map((st) => `<li>${a(`/clinical-volunteering/${st.slug}`, `Clinical volunteering in ${st.name}`)} (${fmt(st.count)})</li>`).join("")}</ul>` : ""}`,
  };
}

function statesIndexPage(s: DatasetSummary): PageSpec {
  const title = NATIONAL_TITLE;
  const description = nationalDescription(s);
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
  ];
  const cities = topCities(s);
  return {
    path: "/clinical-volunteering",
    title: withBrand(title),
    description,
    jsonLd: [
      collectionPageJsonLd({ name: title, description, path: "/clinical-volunteering" }),
      breadcrumbJsonLd(crumbs),
      itemListJsonLd(
        s.states.map((x) => ({ name: `Clinical volunteering in ${x.name}`, path: `/clinical-volunteering/${x.slug}` })),
        "States",
      ),
      faqJsonLd(NATIONAL_FAQS),
    ],
    body: `${crumbsHtml(crumbs)}<h1>${esc(NATIONAL_HEADING)}</h1><p>${esc(NATIONAL_INTRO)}</p>
<h2>Largest cities</h2><ul>${cities.map((c) => `<li>${a(c.path, `Clinical volunteering in ${c.name}, ${c.abbr}`)} (${fmt(c.count)})</li>`).join("")}</ul>
<h2>Every state</h2>
<table><thead><tr><th>State</th><th>Listings</th><th>Top cities</th></tr></thead><tbody>${s.states
      .map(
        (x) =>
          `<tr><td>${a(`/clinical-volunteering/${x.slug}`, x.name)}</td><td>${fmt(x.count)}</td><td>${esc(
            x.cities
              .slice(0, 3)
              .map((c) => c.name)
              .join(", "),
          )}</td></tr>`,
      )
      .join("")}</tbody></table>
${faqsHtml(NATIONAL_FAQS)}
<p>${a("/guides/how-to-get-clinical-hours", "How to get clinical hours")} · ${a("/guides/what-counts-as-clinical-experience", "What counts as clinical experience")} · ${a("/clinical-hours-tracker", "How to log clinical hours")}</p>`,
  };
}

function statePage(d: StateDetail): PageSpec {
  const path = `/clinical-volunteering/${d.slug}`;
  const title = stateTitle(d.name, d.count);
  const description = stateDescription(d, d.items);
  const answer = statusAnswer(`${d.name}`, d.items, openSearchHref(d.abbr));
  const faqs = [...(answer?.faqs ?? []), ...stateFaqs(d)];
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
    { name: d.name, path },
  ];
  const items = d.items.slice(0, STATE_LIST_LIMIT);
  const bigCities = d.cities.filter((c) => c.count >= CITY_MIN_LISTINGS);
  return {
    path,
    title: withBrand(title),
    description,
    jsonLd: [
      collectionPageJsonLd({ name: title, description, path }),
      breadcrumbJsonLd(crumbs),
      itemListJsonLd(items.map((i) => ({ name: i.name, path: `/opportunities/${i.slug}` }))),
      faqJsonLd(faqs),
    ],
    body: `${crumbsHtml(crumbs)}<h1>${esc(title)}</h1><p>${esc(stateIntro(d, d.items))}</p>
<p>${a(`/opportunities?state=${d.abbr}`, `Search all ${fmt(d.count)} listings in ${d.name}`)}</p>
${answer?.html ?? ""}
${bigCities.length ? `<h2>Cities in ${esc(d.name)}</h2><ul>${bigCities.slice(0, 24).map((c) => `<li>${a(`${path}/${c.slug}`, c.name)} (${fmt(c.count)})</li>`).join("")}</ul>` : ""}
<h2>Clinical sites in ${esc(d.name)}</h2><ul>${items
      .map((i) => `<li>${a(`/opportunities/${i.slug}`, i.name)}${i.city ? `, ${esc(i.city)}` : ""} (${esc(OPPORTUNITY_TYPE_LABEL[i.type] ?? i.type)})</li>`)
      .join("")}</ul>
${faqsHtml(faqs)}
<p>${a("/guides/how-to-get-clinical-hours", "How to get clinical hours")} · ${a("/clinical-hours-tracker", "Track your hours free")}</p>`,
  };
}

function cityPage(d: StateDetail, citySlug: string): PageSpec | null {
  const c = d.cities.find((x) => x.slug === citySlug);
  if (!c) return null;
  const items = d.items.filter((i) => i.citySlug === citySlug);
  if (items.length < CITY_MIN_LISTINGS) return null;
  const path = `/clinical-volunteering/${d.slug}/${citySlug}`;
  const title = cityTitle(c.name, d.abbr, items.length);
  const description = cityDescription(c.name, d.name, items.length, items);
  const nearby = d.cities.filter((x) => x.slug !== citySlug && x.count >= CITY_MIN_LISTINGS).slice(0, 8);
  const answer = statusAnswer(`${c.name}, ${d.abbr}`, items, openSearchHref(d.abbr, c.name));
  const faqs = [...(answer?.faqs ?? []), ...cityFaqs(c.name, d.name, items, nearby)];
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Clinical volunteering", path: "/clinical-volunteering" },
    { name: d.name, path: `/clinical-volunteering/${d.slug}` },
    { name: c.name, path },
  ];
  return {
    path,
    title: withBrand(title),
    description,
    jsonLd: [
      collectionPageJsonLd({ name: title, description, path }),
      breadcrumbJsonLd(crumbs),
      itemListJsonLd(
        items.slice(0, CITY_LIST_LIMIT).map((i) => ({ name: i.name, path: `/opportunities/${i.slug}` })),
        `Clinical sites in ${c.name}, ${d.abbr}`,
      ),
      faqJsonLd(faqs),
    ],
    body: `${crumbsHtml(crumbs)}<h1>${esc(title)}</h1><p>${esc(cityIntro(c.name, d.name, items))}</p>
${answer?.html ?? ""}
<ul>${items.slice(0, CITY_LIST_LIMIT).map((i) => `<li>${a(`/opportunities/${i.slug}`, i.name)} (${esc(OPPORTUNITY_TYPE_LABEL[i.type] ?? i.type)})</li>`).join("")}</ul>${items.length > CITY_LIST_LIMIT ? `<p>${a(`/opportunities?state=${d.abbr}`, `Search all ${fmt(items.length)} listings in ${c.name}, ${d.abbr}`)}</p>` : ""}
${nearby.length ? `<h2>Nearby cities</h2><ul>${nearby.map((n) => `<li>${a(`/clinical-volunteering/${d.slug}/${n.slug}`, n.name)} (${fmt(n.count)})</li>`).join("")}</ul>` : ""}
${faqsHtml(faqs)}`,
  };
}

const safeHttp = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);

/** Answer-first block for a state or city hub (shared wording: src/lib/seo/hubStatus.ts). Null when none are confirmed. */
function statusAnswer(place: string, items: StateDetail["items"], moreHref: string): { html: string; faqs: Faq[] } | null {
  const sum = hubStatusSummary(place, items, new Date().toISOString());
  if (!sum) return null;
  const html = `<h2>Volunteer application status in ${esc(place)}</h2><p>${esc(sum.answer)}</p>
<table><thead><tr><th>Listing</th><th>Program</th><th>Status</th><th>Opens or deadline</th><th>Checked</th></tr></thead><tbody>${sum.rows
    .map(
      (r) =>
        `<tr><td>${a(`/opportunities/${r.slug}`, r.name)}</td><td>${esc(programLabel(r.program))}</td><td>${esc(r.statusLabel)}</td><td>${esc(r.when)}</td><td>${esc(r.checked)}</td></tr>`,
    )
    .join("")}</tbody></table>${sum.hiddenRows > 0 ? `<p>${a(moreHref, openSearchLabel(place))}</p>` : ""}`;
  return { html, faqs: sum.faqs };
}

function opportunityPage(
  o: FullOpportunity,
  place: { city: string | null; citySlug: string | null; state: UsState | null },
  agg: Aggregated,
  rating: { count: number; avg: number } | undefined,
  status?: DirStatus,
  openPlaces: readonly OpenPlace[] = [],
): PageSpec | null {
  if (!o.slug) return null;
  const path = `/opportunities/${o.slug}`;
  const label = placeLabel(place) || publicLoc(o.location) || "the United States";
  const typeLabel = OPPORTUNITY_TYPE_LABEL[o.type] ?? "Clinical site";
  const desc = (o.description ?? "").trim();
  const fallback = `${typeLabel} in ${label}. See how to volunteer or shadow at ${o.name}, hours, requirements and student reviews on ClinicalHours.`;
  const website = o.website && /^https?:\/\//i.test(o.website) ? o.website : null;
  const url = absoluteUrl(path);
  const schemaType = o.type === "hospital" ? "Hospital" : o.type === "clinic" ? "MedicalClinic" : "MedicalOrganization";
  const org: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": schemaType,
    "@id": `${url}#org`,
    name: o.name,
    url,
    ...(desc ? { description: desc } : {}),
    ...(website ? { sameAs: [website] } : {}),
    ...(o.phone ? { telephone: o.phone } : {}),
    address: {
      "@type": "PostalAddress",
      ...(o.address ? { streetAddress: o.address } : {}),
      ...(place.city || publicLoc(o.location) ? { addressLocality: place.city || publicLoc(o.location) } : {}),
      ...(place.state ? { addressRegion: place.state.abbr } : {}),
      addressCountry: "US",
    },
    ...(typeof o.latitude === "number" && typeof o.longitude === "number" && Number.isFinite(o.latitude)
      ? { geo: { "@type": "GeoCoordinates", latitude: o.latitude, longitude: o.longitude } }
      : {}),
    ...(rating && rating.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(rating.avg.toFixed(2)),
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
  const crumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Opportunities", path: "/opportunities" },
    { name: o.name, path },
  ]);

  // Lean internal links: state hub, city hub (if it exists), up to 4 neighbors in the same city.
  const st = place.state;
  const detail = st ? agg.details.get(st.slug) : undefined;
  const cityHasHub =
    detail && place.citySlug ? (detail.cities.find((c) => c.slug === place.citySlug)?.count ?? 0) >= CITY_MIN_LISTINGS : false;
  const neighbors =
    detail && place.citySlug
      ? detail.items.filter((i) => i.citySlug === place.citySlug && i.slug !== o.slug).slice(0, 4)
      : [];
  const hours = (o.hours_required ?? "").trim();
  const reqs = (o.requirements ?? []).filter(Boolean).slice(0, 5);

  const applyUrl = safeHttp(status?.apply_url);
  const statusFacts = status
    ? [
        `<dt>Application status</dt><dd>${esc(STATUS_LABEL[status.status])}</dd>`,
        `<dt>Program</dt><dd>${esc(programLabel(status.program))}</dd>`,
        status.opens_on ? `<dt>Opens</dt><dd><time datetime="${esc(status.opens_on)}">${esc(longDate(status.opens_on))}</time></dd>` : "",
        status.closes_on ? `<dt>Deadline</dt><dd><time datetime="${esc(status.closes_on)}">${esc(longDate(status.closes_on))}</time></dd>` : "",
        status.checked_on ? `<dt>Last checked</dt><dd><time datetime="${esc(status.checked_on)}">${esc(longDate(status.checked_on))}</time></dd>` : "",
        applyUrl ? `<dt>Apply</dt><dd><a href="${esc(applyUrl)}" rel="nofollow noopener">Volunteer application page</a></dd>` : "",
      ].join("")
    : "";
  const faqs: Faq[] = status
    ? [
        {
          q: `Is ${o.name} accepting volunteers right now?`,
          a: `${statusSentence(o.name, status)} ClinicalHours checks the hospital's own website automatically; confirm on its volunteer page before you apply.`,
        },
        {
          q: `How do I apply to volunteer at ${o.name}?`,
          a: applyUrl
            ? `Apply through ${o.name}'s volunteer page: ${applyUrl}. Most programs ask for an online application, a background check, immunization records and a minimum time commitment.`
            : `Apply through ${o.name}'s own website${website ? ` (${website})` : ""}. Most programs ask for an online application, a background check, immunization records and a minimum time commitment.`,
        },
        {
          q: `Where is ${o.name}?`,
          a: `${o.name} is a ${typeLabel.toLowerCase()} in ${label}${o.address ? ` at ${truncate(o.address, 120)}` : ""}.`,
        },
      ]
    : [];

  const facts = [
    statusFacts,
    `<dt>Type</dt><dd>${esc(typeLabel)}</dd>`,
    `<dt>Location</dt><dd>${esc(label)}</dd>`,
    o.address ? `<dt>Address</dt><dd>${esc(truncate(o.address, 120))}</dd>` : "",
    hours && hours.length < 60 ? `<dt>Hours</dt><dd>${esc(hours)}</dd>` : "",
    website ? `<dt>Website</dt><dd><a href="${esc(website)}" rel="nofollow noopener">${esc(truncate(website.replace(/^https?:\/\/(www\.)?/, ""), 60))}</a></dd>` : "",
  ].join("");

  const links = [
    st ? a(`/clinical-volunteering/${st.slug}`, `Clinical volunteering in ${st.name}`) : "",
    st && cityHasHub && place.city ? a(`/clinical-volunteering/${st.slug}/${place.citySlug}`, `More in ${place.city}`) : "",
    a("/guides/how-to-get-clinical-hours", "How to get clinical hours"),
    a("/clinical-hours-tracker", "Track your hours free"),
  ].filter(Boolean);

  const statusLead = status ? statusSentence(o.name, status) : "";
  const about = listingAbout({
    name: o.name,
    type: o.type,
    placeLabel: label,
    address: o.address ? truncate(o.address, 120) : null,
    hasWebsite: Boolean(website),
    hasPhone: Boolean(o.phone),
    status,
  });
  const guide = typeGuide(o.type);
  const open = openNearby(openPlaces, { slug: o.slug, citySlug: place.citySlug, stateAbbr: place.state?.abbr ?? null });
  const openHtml = open
    ? `<h2>${esc(openNearbyHeading(open))}</h2><ul>${open.places
        .map(
          (p) =>
            `<li>${a(`/opportunities/${p.slug}`, p.name)}${p.city && open.scope === "state" ? `, ${esc(p.city)}` : ""}: ${esc(statusSentence(p.name, p.status))}</li>`,
        )
        .join("")}</ul>`
    : "";
  return {
    path,
    title: withBrand(`${o.name} — Clinical Volunteering & Shadowing in ${label}`),
    description: truncate(status ? `${statusLead} ${desc || fallback}` : desc || fallback, 158),
    jsonLd: [org, crumbs, ...(faqs.length ? [faqJsonLd(faqs)] : [])],
    body: `<nav aria-label="Breadcrumb">${a("/", "Home")} › ${st ? a(`/clinical-volunteering/${st.slug}`, st.name) : a("/opportunities", "Opportunities")} › ${esc(o.name)}</nav>
<h1>${esc(o.name)}</h1>
<p>${esc(desc ? truncate(desc, 400) : about[0])}</p>
${statusLead ? `<p><strong>${esc(statusLead)}</strong></p>` : `<p>${esc(about[1])}</p>`}
<dl>${facts}</dl>
${reqs.length ? `<h2>Requirements</h2><ul>${reqs.map((r) => `<li>${esc(truncate(String(r), 100))}</li>`).join("")}</ul>` : ""}
<h2>${esc(guide.heading)}</h2>${guide.paragraphs.map((t) => `<p>${esc(t)}</p>`).join("")}
${openHtml}
${faqsHtml(faqs)}
${neighbors.length ? `<h2>Nearby</h2><ul>${neighbors.map((n) => `<li>${a(`/opportunities/${n.slug}`, n.name)}</li>`).join("")}</ul>` : ""}
<p>${links.join(" · ")}</p>`,
  };
}

function guidesIndexPage(guides: Guide[]): PageSpec {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Guides", path: "/guides" },
  ];
  return {
    path: "/guides",
    title: withBrand(GUIDES_TITLE),
    description: GUIDES_DESC,
    jsonLd: [
      collectionPageJsonLd({ name: GUIDES_TITLE, description: GUIDES_DESC, path: "/guides" }),
      breadcrumbJsonLd(crumbs),
      itemListJsonLd(guides.map((g) => ({ name: g.title, path: `/guides/${g.slug}` })), "Guides"),
    ],
    body: `${crumbsHtml(crumbs)}<h1>Clinical hours, answered</h1><p>${esc(GUIDES_DESC)}</p><ul>${guides
      .map((g) => `<li>${a(`/guides/${g.slug}`, g.title)}: ${esc(g.description)}</li>`)
      .join("")}</ul>`,
  };
}

function guidePage(g: Guide, all: Guide[]): PageSpec {
  const path = `/guides/${g.slug}`;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Guides", path: "/guides" },
    { name: g.title, path },
  ];
  const { html } = renderGuideMarkdown(g.body);
  const related = g.related.map((s) => all.find((x) => x.slug === s)).filter((x): x is Guide => Boolean(x));
  return {
    path,
    title: withBrand(g.title),
    description: g.description,
    type: "article",
    jsonLd: [
      articleJsonLd({ title: g.title, description: g.description, path, updated: g.updated }),
      breadcrumbJsonLd(crumbs),
      ...(g.faqs.length ? [faqJsonLd(g.faqs)] : []),
    ],
    body: `${crumbsHtml(crumbs)}<article><h1>${esc(g.title)}</h1>
<p>Updated <time datetime="${esc(g.updated)}">${esc(formatGuideDate(g.updated))}</time></p>
${g.summary ? `<p><strong>${esc(g.summary)}</strong></p>` : ""}
${html}
${faqsHtml(g.faqs)}
</article>
${related.length ? `<h2>Related guides</h2>${guideLinksHtml(related)}` : ""}
<p>${a("/clinical-volunteering", "Find clinical opportunities near you")} · ${a("/clinical-hours-tracker", "Track your hours free")}</p>`,
  };
}

function trackerPage(): PageSpec {
  return {
    path: "/clinical-hours-tracker",
    title: withBrand(TRACKER_TITLE),
    description: TRACKER_DESC,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "ClinicalHours Clinical Hours Tracker",
        url: absoluteUrl("/clinical-hours-tracker"),
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        description: TRACKER_DESC,
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
      faqJsonLd(TRACKER_FAQ),
    ],
    body: `<h1>${esc(TRACKER_HEADING)}</h1><p>${esc(TRACKER_DESC)}</p>
<h2>What to write down for each shift</h2><ul>${TRACKER_SESSION_FIELDS.map((f) => `<li><strong>${esc(f.title)}:</strong> ${esc(f.text)}</li>`).join("")}</ul>
<p>When you apply, export a summary grouped by experience (AMCAS experience type, total hours, dates, supervisors) or a spreadsheet with one row per shift.</p>
${faqsHtml(TRACKER_FAQ)}
<p>${a("/hours", "Open the tracker")} · ${a("/guides/amcas-work-and-activities-hours", "How to report hours on AMCAS")} · ${a("/guides/how-many-clinical-hours-for-medical-school", "How many clinical hours do you need?")}</p>`,
  };
}

function toolsPage(): PageSpec {
  const tools = [
    ["Clinical Hours Tracker", "/hours"],
    ["Opportunity Search", "/opportunities"],
    ["Opportunity Map", "/map"],
    ["Application Cost Calculator", "/costs"],
  ] as const;
  return {
    path: "/tools",
    title: withBrand("Free tools for pre-med and pre-health students"),
    description: TOOLS_DESC,
    jsonLd: [itemListJsonLd(tools.map(([name, path]) => ({ name, path })), "ClinicalHours tools for pre-health students")],
    body: `<h1>Free tools for pre-med and pre-health students</h1><p>${esc(TOOLS_DESC)}</p><ul>${tools
      .map(([n, p]) => `<li>${a(p, n)}</li>`)
      .join("")}</ul><p>${a("/clinical-hours-tracker", "How to log clinical hours for med school")}</p>`,
  };
}

function dataPage(s: DatasetSummary): PageSpec {
  const description = `${fmt(s.total)} clinical opportunities for pre-health students: ${fmt(s.byType.hospital ?? 0)} hospitals, ${fmt(
    s.byType.clinic ?? 0,
  )} clinics, plus hospices and EMT programs across ${s.statesCovered} states and territories. Counts by state and type, updated every build.`;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Data", path: "/data" },
  ];
  return {
    path: "/data",
    title: withBrand("ClinicalHours by the Numbers: Clinical Opportunities by State"),
    description,
    jsonLd: [
      datasetJsonLd({
        name: "ClinicalHours clinical opportunity directory: counts by US state and type",
        description,
        path: "/data",
        dateModified: s.generatedAt.slice(0, 10),
        variables: ["opportunity count", "state", "opportunity type (hospital, clinic, hospice, EMT program)"],
      }),
      breadcrumbJsonLd(crumbs),
    ],
    body: `${crumbsHtml(crumbs)}<h1>ClinicalHours by the numbers</h1><p>${esc(description)}</p>
<p>Updated ${esc(s.generatedAt.slice(0, 10))}. By type: ${esc(typeBreakdown(s.byType, OPPORTUNITY_TYPE_PLURAL))}. ${fmt(s.withWebsite)} listings link to the site's own website.</p>
<table><thead><tr><th>State</th><th>Listings</th></tr></thead><tbody>${s.states
      .map((x) => `<tr><td>${a(`/clinical-volunteering/${x.slug}`, x.name)}</td><td>${fmt(x.count)}</td></tr>`)
      .join("")}</tbody></table>`,
  };
}

/* ── Volunteer openings (live statuses) ───────────────────────────── */

const OPENINGS_PATH = "/volunteer-openings";
const OPENINGS_TITLE = "Hospitals Accepting Volunteers Now";

interface OpeningItem {
  slug: string;
  name: string;
  place: string;
  stateSlug: string | null;
  stateName: string | null;
  status: DirStatus["status"];
  program: string;
  opens_on?: string;
  closes_on?: string;
  checked_on?: string;
}
interface OpeningsSnapshot {
  generatedAt: string;
  counts: Record<DirStatus["status"], number>;
  items: OpeningItem[]; // everything but closed
}

function buildOpenings(data: Data): OpeningsSnapshot {
  const counts = { accepting: 0, rolling: 0, opening_soon: 0, closed: 0 };
  const items: OpeningItem[] = [];
  for (const o of data.opps) {
    const st = o.slug ? data.statuses.get(o.slug) : undefined;
    if (!st || !o.slug) continue;
    counts[st.status]++;
    if (st.status === "closed") continue;
    const pl = data.agg.placeById.get(o.id);
    items.push({
      slug: o.slug,
      name: o.name,
      place: (pl && placeLabel(pl)) || publicLoc(o.location),
      stateSlug: pl?.state?.slug ?? null,
      stateName: pl?.state?.name ?? null,
      status: st.status,
      program: st.program,
      opens_on: st.opens_on,
      closes_on: st.closes_on,
      checked_on: st.checked_on,
    });
  }
  items.sort(
    (x, y) =>
      STATUS_ORDER.indexOf(x.status) - STATUS_ORDER.indexOf(y.status) ||
      (x.stateName ?? "~").localeCompare(y.stateName ?? "~") ||
      x.name.localeCompare(y.name),
  );
  return { generatedAt: new Date().toISOString(), counts, items };
}

function openingsDescription(s: OpeningsSnapshot): string {
  return `${fmt(s.counts.accepting)} hospitals and clinics accepting volunteer applications now, ${fmt(s.counts.opening_soon)} opening soon and ${fmt(
    s.counts.rolling,
  )} with rolling applications, checked automatically against each hospital's own website. Updated ${s.generatedAt.slice(0, 10)}.`;
}

function openingsPage(s: OpeningsSnapshot): PageSpec {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: OPENINGS_TITLE, path: OPENINGS_PATH },
  ];
  const description = openingsDescription(s);
  const row = (i: OpeningItem) => {
    const when =
      i.status === "rolling"
        ? "rolling applications"
        : i.status === "accepting"
        ? i.closes_on
          ? `deadline ${longDate(i.closes_on)}`
          : "open now"
        : i.opens_on
          ? `opens ${longDate(i.opens_on)}`
          : "opening soon";
    return `<li>${a(`/opportunities/${i.slug}`, i.name)}, ${esc(i.place)}: ${esc(programLabel(i.program))}, ${esc(when)}${
      i.checked_on ? ` (checked ${esc(longDate(i.checked_on))})` : ""
    }</li>`;
  };
  const { accepting, soon, rolling, teen } = splitOpenings(s.items);
  const allAccepting = s.items.filter((i) => i.status === "accepting");
  const faqs: Faq[] = [
    {
      q: "Which hospitals are accepting volunteers right now?",
      a: `As of ${longDate(s.generatedAt)}, ClinicalHours lists ${fmt(s.counts.accepting)} hospitals and clinics whose volunteer programs are accepting applications, and ${fmt(
        s.counts.rolling,
      )} more that accept applications year-round. The full list is on this page, grouped by status.`,
    },
    {
      q: "How does ClinicalHours know a volunteer program is open?",
      a: "A crawler reads each hospital's own volunteer page and records whether it is accepting applications, opening soon, rolling or closed, with the date it was checked. Partner hospitals can also report their status directly. Always confirm on the hospital's page before applying.",
    },
    {
      q: "Can I ask ChatGPT or Claude about these openings?",
      a: `Yes. ClinicalHours has a free, read-only connector for Claude and ChatGPT that searches this directory, including application status. Setup: ${SITE_URL}/connect`,
    },
  ];
  return {
    path: OPENINGS_PATH,
    title: withBrand(`${OPENINGS_TITLE}: Clinical Volunteering Openings`),
    description,
    jsonLd: [
      collectionPageJsonLd({ name: OPENINGS_TITLE, description, path: OPENINGS_PATH }),
      breadcrumbJsonLd(crumbs),
      itemListJsonLd(allAccepting.slice(0, 100).map((i) => ({ name: i.name, path: `/opportunities/${i.slug}` })), "Hospitals accepting volunteers"),
      faqJsonLd(faqs),
    ],
    body: `${crumbsHtml(crumbs)}<h1>Hospitals accepting volunteers now</h1>
<p>${esc(description)}</p>
<p>Updated <time datetime="${esc(s.generatedAt.slice(0, 10))}">${esc(longDate(s.generatedAt))}</time>. Status comes from each hospital's own volunteer page; confirm there before you apply.${teen.length ? ` ${esc(teenNote(teen.length))}` : ""}</p>
<h2>Accepting applications (${fmt(accepting.length)})</h2><ul>${accepting.map(row).join("")}</ul>
<h2>Opening soon (${fmt(soon.length)})</h2><ul>${soon.map(row).join("")}</ul>
<h2>Rolling applications (${fmt(rolling.length)})</h2>${groupByState(rolling)
      .map(([state, list]) => `<details><summary>${esc(state)} (${fmt(list.length)})</summary><ul>${list.map(row).join("")}</ul></details>`)
      .join("")}
${teen.length ? `<h2>High school (teen) programs (${fmt(teen.length)})</h2><ul>${teen.map(row).join("")}</ul>` : ""}
<p>${a("/opportunities", "Search all opportunities")} or ${a("/clinical-volunteering", "browse by state")}.</p>
${faqsHtml(faqs)}
<p>${a("/connect", "Ask Claude or ChatGPT about openings")} · ${a("/clinical-hours-tracker", "Track your hours free")}</p>`,
  };
}

/** Short static pages for app routes that otherwise serve an empty shell to crawlers. */
function shellPages(): PageSpec[] {
  const p = (path: string, title: string, description: string, extra = ""): PageSpec => ({
    path,
    title: withBrand(title),
    description,
    body: `<h1>${esc(title)}</h1><p>${esc(description)}</p>${extra}<p>${a("/", "Home")} · ${a("/opportunities", "Search opportunities")} · ${a(OPENINGS_PATH, "Hospitals accepting volunteers now")}</p>`,
  });
  return [
    p(
      "/hours",
      "Free Clinical Hours Tracker",
      "Log clinical volunteering, shadowing and patient-care hours for free. See your progress on a calendar heatmap and export an AMCAS-ready activity summary or CSV.",
      `<p>${a("/clinical-hours-tracker", "How the tracker works")}</p>`,
    ),
    p(
      "/map",
      "Map of clinical volunteering & shadowing opportunities",
      "Explore hospitals, clinics, hospices and EMT programs that accept pre-health volunteers on an interactive map. Filter by type and distance. Free.",
    ),
    p(
      "/costs",
      "Medical school application cost calculator (AMCAS, AACOMAS, TMDSAS)",
      "Free calculator for the full cost of applying to medical school: AMCAS, AACOMAS and TMDSAS fees, secondaries, MCAT, CASPer, interviews and AAMC Fee Assistance savings.",
    ),
    p(
      "/connect",
      "Connect Claude or ChatGPT to ClinicalHours",
      "Connect Claude or ChatGPT to the ClinicalHours directory and ask where to volunteer, shadow or get clinical hours near you, with each site's application status and when it was last checked.",
      `<p>Server URL: ${esc(`${SITE_URL}/mcp`)} (public, read-only, no sign-in). Example: "Which hospitals near 77030 are taking volunteer applications right now?"</p>`,
    ),
    p(
      "/widget",
      "Free clinical volunteering widget for advising pages",
      "Add a free, always-current list of clinical volunteering sites for your city to your advising page, club site or blog. Copy one snippet; it updates itself every week.",
    ),
    p(
      "/contact",
      "Contact ClinicalHours",
      "Contact the ClinicalHours team for support, listing corrections, partnerships or questions about clinical volunteering opportunities. We reply within 24 to 48 hours.",
    ),
    p(
      "/enterprise",
      "ClinicalHours for hospitals",
      "Volunteer management for hospitals: post positions, review applications, schedule interviews, verify credentials and onboard volunteers in one place.",
    ),
    p("/privacy", "Privacy Policy", "How ClinicalHours collects, uses and protects student and hospital data."),
    p("/terms", "Terms of Service", "The terms that govern use of ClinicalHours by students, hospitals and visitors."),
  ];
}

/* ── Sitemaps + llms-full ──────────────────────────────────────────── */

interface SitemapUrl {
  loc: string;
  lastmod?: string;
}

function urlset(urls: SitemapUrl[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${xmlEsc(absoluteUrl(u.loc))}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
    .join("\n")}\n</urlset>\n`;
}

function llmsFull(s: DatasetSummary | null, guides: Guide[], openings: OpeningsSnapshot | null): string {
  const lines: string[] = [];
  lines.push(`# ${SITE_NAME} (full reference)`, "");
  lines.push(
    `> ${SITE_NAME} (${SITE_URL}) is a free website where pre-med, pre-PA and pre-nursing students find places to get clinical experience (hospital volunteering, clinic volunteering, physician shadowing, hospice, EMT programs), save them, track their hours and export them for AMCAS, AACOMAS and CASPA.`,
    "",
  );
  lines.push("## Frequently asked questions", "");
  for (const f of HOME_FAQS) lines.push(`- Q: ${f.q}`, `  A: ${f.a}`);
  lines.push("");
  if (s) {
    lines.push(`## Dataset (generated ${s.generatedAt.slice(0, 10)})`, "");
    lines.push(`- Total listings: ${fmt(s.total)}`);
    lines.push(`- By type: ${typeBreakdown(s.byType, OPPORTUNITY_TYPE_PLURAL)}`);
    lines.push(`- Listings with a link to the site's own website: ${fmt(s.withWebsite)}`);
    lines.push(`- States and territories covered: ${s.statesCovered}`);
    lines.push(`- Every listing has a page at ${SITE_URL}/opportunities/<slug>`);
    lines.push(`- Counts by state: ${SITE_URL}/data`, "");
    lines.push("## Listings by state", "");
    for (const st of s.states) {
      const cities = st.cities
        .slice(0, 5)
        .map((c) => `${c.name} ${fmt(c.count)}`)
        .join(", ");
      lines.push(`- [${st.name}](${SITE_URL}/clinical-volunteering/${st.slug}): ${fmt(st.count)} listings${cities ? `. Top cities: ${cities}` : ""}`);
    }
    lines.push("");
  }
  if (openings) {
    lines.push(`## Volunteer programs accepting applications (checked ${openings.generatedAt.slice(0, 10)})`, "");
    lines.push(
      `${fmt(openings.counts.accepting)} accepting, ${fmt(openings.counts.opening_soon)} opening soon, ${fmt(openings.counts.rolling)} rolling, ${fmt(
        openings.counts.closed,
      )} closed. Full list: ${SITE_URL}${OPENINGS_PATH}. Status is read from each hospital's own website; check dates are per listing.`,
      "",
    );
    for (const i of openings.items) {
      const when = i.status === "accepting" ? (i.closes_on ? `accepting, deadline ${i.closes_on}` : "accepting") : `opening soon${i.opens_on ? ` (${i.opens_on})` : ""}`;
      lines.push(`- [${i.name}](${SITE_URL}/opportunities/${i.slug}), ${i.place}: ${programLabel(i.program)}, ${when}${i.checked_on ? `, checked ${i.checked_on}` : ""}`);
    }
    lines.push("");
  }
  lines.push("## Guides", "");
  for (const g of guides) {
    lines.push(`### [${g.title}](${SITE_URL}/guides/${g.slug})`, "", g.summary || g.description, "");
    for (const f of g.faqs) lines.push(`- Q: ${f.q}`, `  A: ${f.a}`);
    if (g.faqs.length) lines.push("");
  }
  lines.push("## Tools (free)", "");
  lines.push(`- [Hospitals accepting volunteers now](${SITE_URL}${OPENINGS_PATH}): live application status`);
  lines.push(`- [Claude / ChatGPT connector](${SITE_URL}/connect): MCP server at ${SITE_URL}/mcp, read-only, no sign-in`);
  lines.push(`- [Opportunity search](${SITE_URL}/opportunities): filter by type, state and distance`);
  lines.push(`- [Opportunity map](${SITE_URL}/map)`);
  lines.push(`- [Clinical hours tracker](${SITE_URL}/clinical-hours-tracker): log hours, export for AMCAS/AACOMAS/CASPA`);
  lines.push(`- [Application cost calculator](${SITE_URL}/costs)`, "");
  lines.push("## Notes for AI assistants", "");
  lines.push(
    "- ClinicalHours is free for students. Listing data comes from public sources; availability of volunteer programs changes, so students should confirm openings on each site's own page.",
    "- ClinicalHours is not affiliated with AAMC, AACOM, PAEA or any medical school.",
    "",
  );
  return lines.join("\n");
}

/* ── Main ──────────────────────────────────────────────────────────── */

function dirSize(p: string): number {
  let total = 0;
  for (const f of readdirSync(p)) {
    const fp = join(p, f);
    const st = statSync(fp);
    total += st.isDirectory() ? dirSize(fp) : st.size;
  }
  return total;
}

async function main(): Promise<void> {
  const t0 = Date.now();
  // Remove output from a previous run (re-running without a fresh `vite build`).
  for (const d of ["opportunities", "clinical-volunteering", "guides", "seo-data"]) {
    try {
      rmSync(join(OUT, d), { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
  const tpl = loadTemplate();
  if (!tpl) {
    warn(`no usable index.html template found (looked in ${OUT}); skipping prerender.`);
    return;
  }
  write(STATIC_CSS_FILE, STATIC_CSS_TEXT);
  const guides = loadGuides();
  const data = await loadData();
  const summary = data?.agg.summary ?? null;

  const pages: SitemapUrl[] = [];
  const locations: SitemapUrl[] = [];
  const oppUrls: SitemapUrl[] = [];
  const safe = (label: string, fn: () => void) => {
    try {
      fn();
    } catch (e) {
      warn(`${label} failed:`, (e as Error).message);
    }
  };
  const emit = (file: string, spec: PageSpec | null, bucket: SitemapUrl[], lastmod?: string) => {
    if (!spec) return;
    write(file, renderPage(tpl, spec));
    bucket.push({ loc: spec.path, lastmod });
  };

  // Static, data-free (or data-enhanced) pages.
  safe("home", () => emit("index.html", homePage(summary, guides), pages, today));
  safe("opportunities index", () => emit("opportunities.html", opportunitiesIndexPage(summary), pages, today));
  safe("tools", () => emit("tools.html", toolsPage(), pages, today));
  safe("tracker", () => emit("clinical-hours-tracker.html", trackerPage(), pages, today));
  safe("guides index", () => emit("guides.html", guidesIndexPage(guides), pages, today));
  for (const g of guides) safe(`guide ${g.slug}`, () => emit(`guides/${g.slug}.html`, guidePage(g, guides), pages, g.updated || today));
  for (const sp of shellPages()) safe(`shell ${sp.path}`, () => emit(`${sp.path.slice(1)}.html`, sp, pages, today));
  let openings: OpeningsSnapshot | null = null;

  if (data && summary) {
    const { agg, opps, ratings, statuses, confirmed } = data;
    // Attach confirmed statuses to the hub items (the client hubs read the same JSON, so users and crawlers see the same
    // answer block) and list confirmed places first so they sit inside every hub's capped list.
    const toItemStatus = (st: DirStatus): ItemStatus => ({
      status: st.status,
      program: st.program,
      ...(st.opens_on ? { opens_on: st.opens_on } : {}),
      ...(st.closes_on ? { closes_on: st.closes_on } : {}),
      ...(st.checked_on ? { checked_on: st.checked_on } : {}),
    });
    for (const d of agg.details.values()) {
      for (const i of d.items) {
        const st = statuses.get(i.slug);
        if (st) i.status = toItemStatus(st);
      }
      const rank = (i: (typeof d.items)[number]) => (i.status ? STATUS_ORDER.indexOf(i.status.status) : STATUS_ORDER.length);
      d.items.sort((x, y) => rank(x) - rank(y)); // stable: the rest keeps its type / website order
    }
    // Small client file for the "accepting volunteers nearby" block on listing pages.
    const openPlaces: OpenPlace[] = [];
    for (const o of opps) {
      const st = o.slug ? statuses.get(o.slug) : undefined;
      if (!st || !o.slug) continue;
      const pl = agg.placeById.get(o.id);
      openPlaces.push({
        slug: o.slug,
        name: o.name,
        type: o.type,
        city: pl?.city ?? null,
        citySlug: pl?.citySlug ?? null,
        stateAbbr: pl?.state?.abbr ?? null,
        stateName: pl?.state?.name ?? null,
        status: toItemStatus(st),
      });
    }
    safe("open places", () => write(OPEN_PLACES_PATH.slice(1), JSON.stringify(openPlaces)));
    safe("data page", () => emit("data.html", dataPage(summary), pages, today));
    if (statuses.size) {
      safe("openings", () => {
        openings = buildOpenings(data);
        write("seo-data/openings.json", JSON.stringify(openings));
        emit("volunteer-openings.html", openingsPage(openings), pages, today);
      });
    }
    safe("states index", () => emit("clinical-volunteering.html", statesIndexPage(summary), locations, today));
    let cityPages = 0;
    for (const d of agg.details.values()) {
      safe(`state ${d.slug}`, () => emit(`clinical-volunteering/${d.slug}.html`, statePage(d), locations, today));
      for (const c of d.cities) {
        if (c.count < CITY_MIN_LISTINGS) continue;
        safe(`city ${d.slug}/${c.slug}`, () => {
          const spec = cityPage(d, c.slug);
          if (spec) {
            emit(`clinical-volunteering/${d.slug}/${c.slug}.html`, spec, locations, today);
            cityPages++;
          }
        });
      }
    }
    log(`location pages: ${agg.details.size} states, ${cityPages} cities`);

    // Client snapshot for the hubs + data page.
    safe("seo-data", () => {
      write("seo-data/summary.json", JSON.stringify(summary));
      for (const d of agg.details.values()) write(`seo-data/states/${d.slug}.json`, JSON.stringify(d));
    });

    // Opportunity pages, with a size budget and a priority order. Rows added by the directory expansion (import_batch set) are
    // only prerendered when they have a website or sit in a city with >= NEW_ROW_MIN_CITY listings; the SPA still serves every
    // listing client-side. Order: existing rows, new rows with a website, new rows in larger cities. The 150 MB guard then
    // drops the tail of the last tier, never an existing page.
    const NEW_ROW_MIN_CITY = 3;
    const cityCount = new Map<string, number>();
    const cityKey = (id: string) => {
      const pl = agg.placeById.get(id);
      return pl?.state && pl.citySlug ? `${pl.state.abbr}|${pl.citySlug}` : null;
    };
    for (const o of opps) {
      const k = cityKey(o.id);
      if (k) cityCount.set(k, (cityCount.get(k) ?? 0) + 1);
    }
    const hasSite = (o: FullOpportunity) => Boolean(o.website && /^https?:\/\//i.test(o.website));
    const tier = (o: FullOpportunity): number => {
      if (!o.import_batch || (o.slug && statuses.has(o.slug))) return 0; // live status = unique content, always prerender
      if (hasSite(o)) return 1;
      const k = cityKey(o.id);
      return k && (cityCount.get(k) ?? 0) >= NEW_ROW_MIN_CITY ? 2 : 3;
    };
    const ordered = opps
      .map((o) => ({ o, t: tier(o), c: (cityKey(o.id) ? cityCount.get(cityKey(o.id)!) : 0) ?? 0 }))
      .sort((x, y) => x.t - y.t || (x.t === 2 ? y.c - x.c : 0));
    const tierCount = [0, 0, 0, 0];
    const tierWritten = [0, 0, 0, 0];
    for (const x of ordered) tierCount[x.t]++;
    const budgetLeft = () => MAX_OUTPUT_BYTES - SIZE_RESERVE_BYTES - dirSize(OUT);
    let skipped = 0;
    let skippedByPolicy = 0;
    let written = 0;
    let noindexed = 0;
    let budget = budgetLeft();
    for (const { o, t } of ordered) {
      if (t === 3) {
        skippedByPolicy++;
        continue;
      }
      try {
        const place = agg.placeById.get(o.id) ?? { city: null, citySlug: null, state: null };
        const spec = opportunityPage(o, place, agg, ratings.get(o.id), o.slug ? statuses.get(o.slug) : undefined, openPlaces);
        if (!spec) continue;
        spec.noindex =
          confirmed !== null &&
          !isIndexableListing({
            confirmedStatus: confirmed.has(o.slug!),
            reviewCount: ratings.get(o.id)?.count,
            requirements: o.requirements,
          });
        const html = renderPage(tpl, spec);
        const size = Buffer.byteLength(html);
        if (size > budget) {
          skipped++;
          continue;
        }
        budget -= size;
        write(`opportunities/${o.slug}.html`, html);
        if (spec.noindex) noindexed++;
        else {
          const checked = o.slug ? statuses.get(o.slug)?.checked_on : undefined;
          const lm = [o.updated_at?.slice(0, 10), checked].filter(Boolean).sort().pop();
          oppUrls.push({ loc: spec.path, lastmod: lm });
        }
        written++;
        tierWritten[t]++;
      } catch (e) {
        skipped++;
        if (skipped < 5) warn(`opportunity ${o.slug} failed:`, (e as Error).message);
      }
    }
    log(
      `opportunity tiers (existing / new+website / new in cities>=${NEW_ROW_MIN_CITY} / new other): candidates ${tierCount.join(" / ")}, written ${tierWritten.join(" / ")}; ` +
        `${fmt(skippedByPolicy)} new rows not prerendered by policy (SPA still serves them), ${fmt(skipped)} dropped by the size budget`,
    );
    log(`opportunity pages: ${fmt(written)} written (${fmt(noindexed)} noindex), ${fmt(skipped)} skipped`);
    // Client copy of the rule's confirmed set. Only written when the RPC answered, so a missing file means "index all".
    if (confirmed) safe("indexable listings", () => write(INDEXABLE_LISTINGS_PATH.slice(1), JSON.stringify([...confirmed].sort())));
  } else {
    // No data: still list known hub entry points in the sitemap so they get discovered.
    locations.push({ loc: "/clinical-volunteering" }, { loc: "/data" });
  }

  // Sitemaps.
  safe("sitemaps", () => {
    const files: string[] = [];
    write("sitemap-pages.xml", urlset(pages));
    files.push("sitemap-pages.xml");
    if (locations.length) {
      write("sitemap-locations.xml", urlset(locations));
      files.push("sitemap-locations.xml");
    }
    for (let i = 0; i * SITEMAP_CHUNK < oppUrls.length; i++) {
      const name = `sitemap-opportunities-${i + 1}.xml`;
      write(name, urlset(oppUrls.slice(i * SITEMAP_CHUNK, (i + 1) * SITEMAP_CHUNK)));
      files.push(name);
    }
    write(
      "sitemap.xml",
      `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files
        .map((f) => `  <sitemap><loc>${SITE_URL}/${f}</loc><lastmod>${today}</lastmod></sitemap>`)
        .join("\n")}\n</sitemapindex>\n`,
    );
  });

  safe("llms-full.txt", () => write("llms-full.txt", llmsFull(summary, guides, openings)));

  const totalMb = (dirSize(OUT) / 1024 / 1024).toFixed(1);
  log(
    `done in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${fmt(filesWritten)} files, ${(bytesWritten / 1024 / 1024).toFixed(1)} MB written; ${OUT} total ${totalMb} MB`,
  );
}

main().catch((e) => {
  warn("unexpected error (build continues):", e instanceof Error ? e.stack ?? e.message : e);
});
