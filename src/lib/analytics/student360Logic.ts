/**
 * Pure helpers for the admin student page: plain-words lines for the activity feed, the one-line summary, merging and
 * grouping of timeline pages, profile field grouping, feature rollups and the JSON / CSV export. No React, no Supabase.
 *
 * Privacy rule (journal): journal TEXT never reaches this module. The server returns metadata only (date, place, word count,
 * Most Meaningful), and the export builders below also strip any text-like key from journal rows as a second line of defence.
 */
import { csvField } from "@/lib/csvSafe";
import { decodeHeard, heardShortLabel } from "@/lib/heardAbout";
import { normalizePath, PATH_CHOICES } from "@/lib/path";
import { centralDayOf, centralStamp } from "./centralTime";
import { fmtDate, fmtDateTime, fmtRelative, humanize } from "./format";

// ---------------------------------------------------------------------------
// Types (shape of the admin_student_* RPC payloads)
// ---------------------------------------------------------------------------

export type Json = Record<string, unknown>;

export interface TimelineItem360 {
  id: string;
  at: string;
  source: "event" | "db";
  type: string;
  category: string;
  path: string | null;
  detail: Json;
  raw: unknown;
  session: string | null;
  pre_signup: boolean;
}

export interface SessionInfo {
  first_at: string;
  last_at: string;
  events: number;
  page_views: number;
  entry_path: string | null;
  device_type: string | null;
  browser: string | null;
  os: string | null;
  referrer_host: string | null;
}

export interface TimelinePage {
  items: TimelineItem360[];
  sessions: Record<string, SessionInfo>;
  has_more: boolean;
}

export const TIMELINE_FILTERS: { key: string; label: string }[] = [
  { key: "pages", label: "Page views" },
  { key: "search", label: "Searches" },
  { key: "listings", label: "Listings opened" },
  { key: "saves", label: "Saves & tracker" },
  { key: "apply", label: "Apply clicks" },
  { key: "features", label: "Features" },
  { key: "hours", label: "Hours" },
  { key: "journal", label: "Journal" },
  { key: "feedback", label: "Feedback & answers" },
  { key: "check", label: "Checks & alerts" },
  { key: "posts", label: "Posts" },
  { key: "email", label: "Email" },
  { key: "account", label: "Account" },
  { key: "premium", label: "Premium" },
  { key: "other", label: "Other" },
];

// ---------------------------------------------------------------------------
// Small formatting helpers
// ---------------------------------------------------------------------------

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}...` : s);

/** "rush-university-medical-center" -> "Rush University Medical Center". */
export function slugToName(slug: string | null | undefined): string | null {
  const s = (slug ?? "").trim();
  if (!s) return null;
  return s
    .replace(/-[0-9a-f]{4,}$/i, "")
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const placeOf = (d: Json): string | null => str(d.name) ?? str(d.place) ?? slugToName(str(d.slug)) ?? null;

export function pathLabel(value: string | null | undefined): string | null {
  const p = normalizePath(value);
  if (p) return PATH_CHOICES.find((c) => c.key === p)?.label ?? humanize(p);
  const v = (value ?? "").trim();
  return v ? clip(v, 40) : null;
}

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

// ---------------------------------------------------------------------------
// Timeline line
// ---------------------------------------------------------------------------

export type LineIcon =
  | "page" | "search" | "listing" | "save" | "apply" | "feature" | "hours" | "journal" | "feedback" | "check"
  | "post" | "email" | "account" | "premium" | "other";

export interface TimelineLine {
  text: string;
  icon: LineIcon;
  /** Page views and similar noise render quieter than real actions. */
  quiet: boolean;
}

const FEATURE_LINES: Record<string, string> = {
  "feedback:shown": "Was shown the feedback prompt",
  "feedback:opened": "Opened the feedback box",
  "feedback:dismissed": "Dismissed the feedback prompt",
  "feedback:submitted": "Submitted feedback",
  "tour:tour_started": "Started the product tour",
  "tour:tour_replayed": "Replayed the product tour",
  "tour:prompt_dismissed": "Dismissed the tour prompt",
  "hours:import_opened": "Opened the hours import",
  "hours:import_completed": "Finished an hours import",
  "hours:import_popup_shown": "Was shown the import prompt",
  "hours:import_popup_dismissed": "Dismissed the import prompt",
  "hours:import_popup_accepted": "Accepted the import prompt",
  "hours:shift_confirmed": "Confirmed a recurring shift",
  "hours:shift_skipped": "Skipped a recurring shift",
  "hours:schedule_created": "Set up a recurring shift",
  "hours:summary_opened": "Opened the application summary",
  "hours:summary_exported": "Exported the application summary",
  "journal:entry_created": "Wrote a journal entry",
  "journal:entry_updated": "Edited a journal entry",
  "journal:entry_deleted": "Deleted a journal entry",
  "tracker:csv_import": "Imported a tracker CSV",
  "tracker:csv_export": "Exported the tracker",
  "tracker:status_changed": "Changed a tracker status",
  "tracker:row_added": "Added a tracker row",
  "tracker:viewed": "Opened the tracker",
  "nearby:viewed": "Opened Nearby",
  "nearby:save": "Saved a place from Nearby",
  "nearby:apply_click": "Tapped Apply from Nearby",
  "profile:resume_uploaded": "Uploaded a resume",
  "profile:resume_removed": "Removed their resume",
  "onboarding:path_selected": "Picked their path",
  "onboarding:shown": "Was shown onboarding",
};

function featureLine(d: Json): string {
  const feature = str(d.feature) ?? str(d.tool) ?? "other";
  const action = str(d.action) ?? str(d.button) ?? str(d.name);
  const known = action ? FEATURE_LINES[`${feature}:${action}`] : undefined;
  if (known) return known;
  const extra = str(d.path) && feature === "onboarding" ? ` (${pathLabel(str(d.path))})` : "";
  return `Used ${humanize(feature)}${action ? `: ${humanize(action).toLowerCase()}` : ""}${extra}`;
}

/** One human-readable line for a feed row. Never throws on odd data. */
export function describeItem(it: Pick<TimelineItem360, "type" | "path" | "detail" | "source">): TimelineLine {
  const d: Json = it.detail && typeof it.detail === "object" ? it.detail : {};
  const line = (text: string, icon: LineIcon, quiet = false): TimelineLine => ({ text, icon, quiet });
  switch (it.type) {
    // --- tracking events ---
    case "page_view":
      return line(`Viewed ${it.path || "a page"}`, "page", true);
    case "opportunity_search": {
      const q = str(d.query);
      const n = str(d.result_count);
      const filters = d.filters && typeof d.filters === "object" ? Object.entries(d.filters as Json).filter(([, v]) => v !== null && v !== "" && v !== false) : [];
      const f = filters.length ? ` · filters: ${filters.map(([k, v]) => `${k}=${String(v)}`).join(", ")}` : "";
      const res = n === null ? "" : n === "0" || d.zero_results === true ? " · no results" : ` · ${n} results`;
      return line(`${q ? `Searched '${clip(q, 80)}'` : "Searched with filters only"}${res}${f}`, "search");
    }
    case "filter_changed":
      return line(`Changed filter ${[str(d.filter), str(d.value)].filter(Boolean).join(": ") || ""}`.trim(), "search", true);
    case "opportunity_viewed":
      return line(`Opened ${slugToName(str(d.slug)) ?? "a listing"}`, "listing", true);
    case "opportunity_saved":
      return line(`Saved ${placeOf(d) ?? "a place"}${str(d.source) ? ` (from ${humanize(String(d.source)).toLowerCase()})` : ""}`, "save");
    case "opportunity_unsaved":
      return line(`Removed ${placeOf(d) ?? "a place"} from saved`, "save");
    case "tracker_status_changed":
      return line(`Changed a tracker status${str(d.status) ? ` to ${humanize(String(d.status))}` : ""}`, "save");
    case "outbound_apply_click": {
      const where = str(d.label) ?? slugToName(str(d.slug)) ?? "a listing";
      return line(`Tapped Apply on ${where}${str(d.destination_host) ? ` → ${d.destination_host}` : ""}`, "apply");
    }
    case "apply_link_clicked":
    case "apply_started":
    case "apply_submitted":
      return line(`${humanize(it.type)}${str(d.status) ? ` · ${humanize(String(d.status))}` : ""}`, "apply");
    case "hours_logged":
    case "hours_edited":
    case "hours_deleted": {
      const verb = it.type === "hours_logged" ? "Logged" : it.type === "hours_edited" ? "Edited" : "Deleted";
      return line(`${verb} ${str(d.hours) ? `${d.hours}h` : "hours"}${str(d.activity_type) ? ` · ${humanize(String(d.activity_type))}` : ""}`, "hours");
    }
    case "tool_used": {
      const feature = str(d.feature) ?? str(d.tool);
      const icon: LineIcon = feature === "hours" ? "hours" : feature === "journal" ? "journal" : feature === "feedback" ? "feedback" : "feature";
      return line(featureLine(d), icon);
    }
    case "login":
      return line(`Signed in${str(d.method) ? ` with ${humanize(String(d.method))}` : ""}`, "account", true);
    case "logout":
      return line("Signed out", "account", true);
    case "auth_viewed":
      return line(`Opened the ${str(d.mode) === "signup" ? "sign-up" : "sign-in"} page`, "account", true);
    case "signup_started":
      return line(`Started sign-up${str(d.method) ? ` with ${humanize(String(d.method))}` : ""}`, "account");
    case "signup":
    case "signup_completed":
      return line(`Created their account${str(d.method) ? ` with ${humanize(String(d.method))}` : ""}`, "account");
    case "email_verified":
      return line("Verified their email", "account");
    case "profile_completed":
      return line("Completed their profile", "account");
    case "identify":
      return line("Identified (browser linked to the account)", "account", true);
    case "guest_mode_entered":
      return line("Entered guest mode", "account", true);
    case "premium_viewed":
      return line("Viewed Premium", "premium");
    case "checkout_started":
      return line("Started checkout", "premium");
    case "web_vitals":
      return line(`Page speed reading${str(d.metric) ? `: ${d.metric}` : ""}`, "other", true);
    case "client_error":
      return line(`Hit an error${str(d.message) ? `: ${clip(String(d.message), 100)}` : ""}`, "other");
    // --- rows from source tables ---
    case "account_created":
      return line(
        `Created their account${str(d.provider) ? ` with ${humanize(String(d.provider))}` : ""}${str(d.signup_landing_path) ? ` · landed on ${d.signup_landing_path}` : ""}`,
        "account",
      );
    case "email_confirmed":
      return line("Confirmed their email address", "account");
    case "heard_about_answered": {
      const h = decodeHeard(str(d.answer));
      return line(`Said they heard about us from: ${h.key ? heardShortLabel(h.key) : "unknown"}${h.detail ? ` (${clip(h.detail, 80)})` : ""}`, "feedback");
    }
    case "place_saved":
      return line(`Saved ${placeOf(d) ?? "a place"} to their tracker${str(d.status) ? ` · ${humanize(String(d.status))}` : ""}`, "save");
    case "tracker_updated":
      return line(`Updated ${placeOf(d) ?? "a tracker row"}${str(d.status) ? ` · now ${humanize(String(d.status))}` : ""}`, "save");
    case "own_place_added":
      return line(`Added their own place: ${placeOf(d) ?? "unnamed"}${str(d.status) ? ` · ${humanize(String(d.status))}` : ""}`, "save");
    case "hours_entry":
      return line(
        `Logged ${str(d.hours) ?? "?"}h at ${placeOf(d) ?? "an unspecified place"}${str(d.care_level) ? ` (${String(d.care_level).toUpperCase()})` : ""}${str(d.entry_date) ? ` for ${fmtDate(String(d.entry_date))}` : ""}`,
        "hours",
      );
    case "shift_schedule_created": {
      const wd = typeof d.weekday === "number" ? WEEKDAYS[d.weekday] : null;
      return line(`Set up a weekly shift at ${placeOf(d) ?? "a place"}${wd ? ` (${wd}${str(d.hours) ? `, ${d.hours}h` : ""})` : ""}`, "hours");
    }
    case "journal_entry_created": {
      const words = typeof d.words === "number" ? `${d.words} words` : null;
      const flags = [words, d.most_meaningful ? "Most Meaningful" : null, placeOf(d)].filter(Boolean).join(" · ");
      return line(`Wrote a journal entry${flags ? ` (${flags})` : ""}. Text is private.`, "journal");
    }
    case "feedback_submitted":
      return line(`Sent feedback (${humanize(str(d.kind) ?? "note").toLowerCase()})${str(d.page) ? ` on ${d.page}` : ""}: ${clip(str(d.body) ?? "", 140)}`, "feedback");
    case "survey_answered":
      return line(`Answered "${humanize(str(d.question) ?? "a question")}" for ${placeOf(d) ?? "a place"}: ${str(d.answer) ?? "-"}`, "feedback");
    case "check_requested":
      return line(`Asked us to check ${placeOf(d) ?? "a place"}${d.handled_at ? " (handled)" : ""}`, "check");
    case "live_check":
      return line(`Ran a live check on ${placeOf(d) ?? "a place"}${str(d.outcome) ? ` · ${humanize(String(d.outcome))}` : ""}`, "check");
    case "status_alert":
      return line(
        `Alert: ${placeOf(d) ?? "a place"} went ${humanize(str(d.from_status) ?? "unknown").toLowerCase()} → ${humanize(str(d.to_status) ?? "unknown").toLowerCase()} (${d.seen ? "seen" : "not seen"}${d.emailed ? ", emailed" : ""})`,
        "check",
      );
    case "review_posted":
      return line(`Reviewed ${placeOf(d) ?? "a place"}${str(d.rating) ? ` · ${d.rating}/5` : ""}`, "post");
    case "question_posted":
      return line(`Asked a question about ${placeOf(d) ?? "a place"}: ${clip(str(d.title) ?? "", 100)}`, "post");
    case "answer_posted":
      return line(`Answered a question: ${clip(str(d.question) ?? "", 100)}`, "post");
    case "email_sent":
      return line(`Email sent: ${clip(str(d.subject) ?? humanize(str(d.kind) ?? "email"), 100)} (${str(d.status) ?? "unknown"})`, "email");
    case "subscription_created":
      return line(`Started a subscription${str(d.plan) ? ` (${humanize(String(d.plan))})` : ""}${str(d.status) ? ` · ${humanize(String(d.status))}` : ""}`, "premium");
    default:
      return line(humanize(it.type), "other", true);
  }
}

// ---------------------------------------------------------------------------
// Merging and grouping
// ---------------------------------------------------------------------------

/** Pages concatenated, repeats removed (by row id), newest first (ties broken by id, like the server cursor). */
export function mergeTimeline(pages: TimelineItem360[][]): TimelineItem360[] {
  const seen = new Set<string>();
  const out: TimelineItem360[] = [];
  for (const page of pages) {
    for (const it of page) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push(it);
    }
  }
  return out.sort((a, b) => (a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1));
}

export interface TimelineBlock {
  key: string;
  session: string | null;
  info: SessionInfo | null;
  preSignup: boolean;
  items: TimelineItem360[];
}
export interface TimelineDay {
  day: string;
  blocks: TimelineBlock[];
}

/** Day (Central) > run of rows from the same session (or from the account itself). Input must be newest first. */
export function groupTimeline(items: TimelineItem360[], sessions: Record<string, SessionInfo>): TimelineDay[] {
  const days: TimelineDay[] = [];
  for (const it of items) {
    const day = it.at ? centralDayOf(it.at) : "unknown";
    let d = days[days.length - 1];
    if (!d || d.day !== day) {
      d = { day, blocks: [] };
      days.push(d);
    }
    let b = d.blocks[d.blocks.length - 1];
    if (!b || b.session !== it.session || b.preSignup !== it.pre_signup) {
      b = { key: `${day}-${d.blocks.length}-${it.session ?? "acct"}`, session: it.session, info: it.session ? sessions[it.session] ?? null : null, preSignup: it.pre_signup, items: [] };
      d.blocks.push(b);
    }
    b.items.push(it);
  }
  return days;
}

export function sessionDurationLabel(info: SessionInfo | null): string | null {
  if (!info) return null;
  const ms = new Date(info.last_at).getTime() - new Date(info.first_at).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const min = Math.round(ms / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

// ---------------------------------------------------------------------------
// Summary sentence
// ---------------------------------------------------------------------------

export interface SummaryInput {
  created_at: string | null;
  providers: string[];
  signup_landing_path: string | null;
  signup_referrer_host: string | null;
  city: string | null;
  saved: number;
  hours_total: number;
  last_active_at: string | null;
}

function signupOrigin(path: string | null, host: string | null): string | null {
  const p = (path ?? "").trim();
  if (p.startsWith("/opportunities/") || p.startsWith("/opportunity/")) return "from a listing page";
  if (p === "/" || p === "") return host ? `from ${host}` : p === "/" ? "from the home page" : null;
  if (p === "/verify-email") return host ? `from ${host}` : null;
  if (host) return `from ${host}`;
  return `from ${p}`;
}

const providerWords = (providers: string[]): string | null => {
  const names = providers.map((p) => (p === "google" ? "Google" : p === "email" ? "email and password" : humanize(p)));
  return names.length ? `via ${names.join(" and ")}` : null;
};

/** "Signed up Nov 12 from a listing page via Google. Saved 3 places in Chicago, logged 12 hours, last seen 2d ago." */
export function buildSummary(s: SummaryInput, now: Date = new Date()): string {
  const signed = [s.created_at ? `Signed up ${fmtDate(s.created_at)}` : "Signed up (date unknown)", signupOrigin(s.signup_landing_path, s.signup_referrer_host), providerWords(s.providers)]
    .filter(Boolean)
    .join(" ");
  const saved = s.saved > 0 ? `Saved ${s.saved} place${s.saved === 1 ? "" : "s"}${s.city ? ` in ${s.city}` : ""}` : "Hasn't saved any places";
  const h = Math.round(s.hours_total * 10) / 10;
  const hours = h > 0 ? `logged ${h} hour${h === 1 ? "" : "s"}` : "hasn't logged hours";
  const seen = s.last_active_at ? `last seen ${fmtRelative(s.last_active_at, now)}` : "never seen using the app";
  return `${signed}. ${saved}, ${hours}, ${seen}.`;
}

// ---------------------------------------------------------------------------
// Profile fields (generic: every column, grouped; unknown columns land in "Other")
// ---------------------------------------------------------------------------

const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Identity", keys: ["id", "full_name", "avatar_url", "phone", "linkedin_url", "bio"] },
  { title: "Academics", keys: ["university", "graduation_year", "major", "gpa", "pre_med_track", "application_cycle", "journey_stage", "clinical_hours", "hours_goal", "research_experience", "certifications", "career_goals", "resume_url"] },
  { title: "Location", keys: ["city", "state"] },
  { title: "Preferences", keys: ["email_opt_in"] },
  { title: "Onboarding", keys: ["onboarding_complete", "dashboard_tutorial_complete", "email_verified", "heard_about", "heard_about_at"] },
  { title: "Signup source", keys: ["signup_landing_path", "signup_referrer_host", "signup_source"] },
  { title: "Premium and billing", keys: ["is_premium", "premium_source", "premium_expires_at", "stripe_customer_id", "stripe_subscription_id"] },
  { title: "Timestamps", keys: ["created_at", "updated_at"] },
];

const LABELS: Record<string, string> = {
  pre_med_track: "Path",
  clinical_hours: "Self-reported hours",
  hours_goal: "Hours goal",
  application_cycle: "Application year",
  heard_about: "How they heard about us",
  heard_about_at: "Answered on",
  email_opt_in: "Email opt-in",
  gpa: "GPA",
  id: "User ID",
  resume_url: "Resume file path",
  signup_source: "Signup source (raw)",
};

export interface ProfileField {
  key: string;
  label: string;
  value: string;
}
export interface ProfileGroup {
  title: string;
  fields: ProfileField[];
}

export const NOT_SET = "not set";

export function formatFieldValue(key: string, v: unknown): string {
  if (v === null || v === undefined) return NOT_SET;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return NOT_SET;
    if (key === "pre_med_track") return pathLabel(t) ?? t;
    if (key === "heard_about") {
      const h = decodeHeard(t);
      return `${h.key ? heardShortLabel(h.key) : t}${h.detail ? `: ${h.detail}` : ""}`;
    }
    if (/_at$/.test(key) && /^\d{4}-\d{2}-\d{2}T/.test(t)) return fmtDateTime(t);
    return t;
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ") : NOT_SET;
  if (typeof v === "object") return Object.keys(v as object).length ? JSON.stringify(v) : NOT_SET;
  return String(v);
}

export function groupProfileFields(profile: Json): ProfileGroup[] {
  const used = new Set<string>();
  const out: ProfileGroup[] = GROUPS.map((g) => ({
    title: g.title,
    fields: g.keys
      .filter((k) => k in profile)
      .map((k) => {
        used.add(k);
        return { key: k, label: LABELS[k] ?? humanize(k), value: formatFieldValue(k, profile[k]) };
      }),
  }));
  const rest = Object.keys(profile)
    .filter((k) => !used.has(k))
    .sort()
    .map((k) => ({ key: k, label: LABELS[k] ?? humanize(k), value: formatFieldValue(k, profile[k]) }));
  if (rest.length) out.push({ title: "Other fields", fields: rest });
  return out.filter((g) => g.fields.length > 0);
}

// ---------------------------------------------------------------------------
// Usage: features and funnel
// ---------------------------------------------------------------------------

export interface FeatureRow {
  feature: string;
  action: string;
  uses: number;
  last_at: string | null;
}
export interface Counts {
  [k: string]: number;
}

export interface NamedFeature {
  label: string;
  uses: number;
  lastAt: string | null;
}

const TOOLS = new Set(["amcas", "competencies", "secondaries", "quiz", "map", "school", "nearby"]);

/** The features the owner asked about, from tracked events plus the matching table counts. */
export function summarizeFeatures(rows: FeatureRow[], counts: Counts): NamedFeature[] {
  const pick = (test: (r: FeatureRow) => boolean, table = 0): NamedFeature => {
    const hit = rows.filter(test);
    const last = hit.map((r) => r.last_at).filter((x): x is string => !!x).sort().pop() ?? null;
    return { label: "", uses: table + hit.reduce((n, r) => n + Number(r.uses || 0), 0), lastAt: last };
  };
  const named = (label: string, f: NamedFeature): NamedFeature => ({ ...f, label });
  return [
    named("Hours log", pick((r) => r.feature === "hours" && !/import|schedule|shift|summary/.test(r.action), counts.hours_entries ?? 0)),
    named("Hours import", pick((r) => /import/.test(r.action) && /completed|csv_import/.test(r.action))),
    named("Recurring shifts", pick((r) => r.feature === "hours" && /schedule|shift/.test(r.action), counts.shift_schedules ?? 0)),
    named("Journal", pick((r) => r.feature === "journal", counts.journal ?? 0)),
    named("Tracker", pick((r) => r.feature === "tracker", (counts.saved ?? 0) + (counts.own_places ?? 0))),
    named("Alerts bell", pick(() => false, counts.saved_with_bell ?? 0)),
    named("Ask us to check", pick(() => false, counts.check_requests ?? 0)),
    named("Application summary", pick((r) => (r.feature === "hours" && /summary/.test(r.action)) || r.feature === "application_kit")),
    named("Cost calculator", pick((r) => r.feature === "costs")),
    named("Other tools", pick((r) => TOOLS.has(r.feature))),
  ];
}

export const FUNNEL_STEPS: { key: string; label: string }[] = [
  { key: "onboarded", label: "Finished onboarding" },
  { key: "saved", label: "Saved a place" },
  { key: "applied", label: "Applied" },
  { key: "logged_hours", label: "Logged hours" },
  { key: "journaled", label: "Journaled" },
  { key: "returned_week2", label: "Came back in week 2" },
];

// ---------------------------------------------------------------------------
// Export (JSON + CSV). Journal text never appears.
// ---------------------------------------------------------------------------

const JOURNAL_TEXT_KEYS = new Set(["body", "title", "tags", "text", "content"]);

/** Keep only metadata keys of a journal row (defence in depth: the server never sends text). */
export function journalMetadata(rows: Json[]): Json[] {
  return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !JOURNAL_TEXT_KEYS.has(k))));
}

export interface StudentRecord {
  profile: Json | null;
  usage: Json | null;
  timeline: TimelineItem360[];
}

export const JOURNAL_PRIVACY_NOTE = "Journal text is private and not shown here";

export function buildExport(rec: StudentRecord, exportedAt: Date = new Date()): Json {
  const p = rec.profile ?? {};
  const journal = Array.isArray(p.journal) ? journalMetadata(p.journal as Json[]) : [];
  return {
    exported_at: exportedAt.toISOString(),
    note: `${JOURNAL_PRIVACY_NOTE}. Only date, place, word count and the Most Meaningful flag are exported.`,
    student: { ...p, journal },
    usage: rec.usage,
    timeline: rec.timeline.map((t) => ({ at: t.at, source: t.source, type: t.type, category: t.category, path: t.path, session: t.session, pre_signup: t.pre_signup, text: describeItem(t).text, properties: t.detail })),
  };
}

const CSV_HEAD = ["section", "date", "item", "detail", "value"];

/** One flat, spreadsheet-safe CSV: section, date, item, detail, value. Cells are neutralized by csvField. */
export function buildStudentCsv(rec: StudentRecord): string {
  const p = rec.profile ?? {};
  const rows: (string | number | null | undefined)[][] = [];
  const add = (section: string, date: unknown, item: unknown, detail?: unknown, value?: unknown) =>
    rows.push([section, date === null || date === undefined ? "" : String(date), item as string, detail as string, value as string]);
  const list = (k: string): Json[] => (Array.isArray(p[k]) ? (p[k] as Json[]) : []);
  const prof = (p.profile ?? {}) as Json;
  for (const g of groupProfileFields(prof)) for (const f of g.fields) add("profile", "", f.label, g.title, f.value);
  for (const [k, v] of Object.entries((p.counts ?? {}) as Json)) add("counts", "", humanize(k), "", v as number);
  for (const r of list("saved")) add("saved", centralStamp(String(r.created_at ?? "")), r.name, `${r.status ?? ""}${r.bell ? " · bell on" : ""}`, r.notes);
  for (const r of list("own_places")) add("own place", centralStamp(String(r.created_at ?? "")), r.organization_name, r.status, r.notes);
  for (const r of list("hours")) add("hours", r.entry_date, r.place, [r.activity_type, r.care_level].filter(Boolean).join(" / "), r.hours);
  for (const r of list("shifts")) add("recurring shift", r.starts_on, r.place, `weekday ${r.weekday} ${r.start_time ?? ""}`, r.hours);
  for (const r of journalMetadata(list("journal"))) add("journal (metadata only)", r.entry_date, r.place, `${r.words ?? 0} words${r.most_meaningful ? " · Most Meaningful" : ""}`, "");
  for (const r of list("feedback")) add("feedback", centralStamp(String(r.created_at ?? "")), `${r.kind} on ${r.page ?? ""}`, "", r.body);
  for (const r of list("survey")) add("survey answer", centralStamp(String(r.created_at ?? "")), `${r.place}: ${r.question}`, r.note, r.answer);
  for (const r of list("check_requests")) add("check request", centralStamp(String(r.created_at ?? "")), r.place, r.handled_at ? "handled" : "open", "");
  for (const r of list("reviews")) add("review", centralStamp(String(r.created_at ?? "")), r.place, r.comment, r.rating);
  for (const r of list("questions")) add("question", centralStamp(String(r.created_at ?? "")), r.place, r.body, r.title);
  for (const r of list("answers")) add("answer", centralStamp(String(r.created_at ?? "")), r.question, "", r.body);
  for (const r of list("email_log")) add("email", centralStamp(String(r.created_at ?? "")), r.subject, r.kind, r.status);
  for (const r of list("subscriptions")) add("subscription", centralStamp(String(r.created_at ?? "")), r.plan_type, r.status, "");
  for (const r of list("alerts")) add("alert", centralStamp(String(r.created_at ?? "")), r.place, `${r.from_status} -> ${r.to_status}`, r.seen_at ? "seen" : "unseen");
  for (const t of rec.timeline) add("activity", centralStamp(t.at), describeItem(t).text, t.type, t.pre_signup ? "before sign-up" : "");
  const line = (cells: unknown[]) => cells.map((c) => csvField(c)).join(",");
  return [line(CSV_HEAD), ...rows.map(line)].join("\n");
}
