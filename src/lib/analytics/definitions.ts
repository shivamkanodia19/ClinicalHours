/**
 * Exact metric definitions shown in info tooltips. They mirror
 * docs/revamp/tracking.md section 3; keep the two in sync.
 */

export const DEFINITIONS = {
  visitors:
    "Distinct browsers (anon_id, or the legacy device id) with at least one clean event in the range. Clean = not a bot, not internal staff/admin/hospital traffic, not a repeated page view within 3s.",
  anon_visitors: "Distinct browsers with a clean event in the range that were not signed in at the time.",
  sessions:
    "Distinct sessions with a clean event. A session ends after 30 minutes without activity; legacy rows were sessionized with the same rule.",
  page_views: "Clean page_view events in the range.",
  new_signups:
    "Student accounts created in the range (analytics_students: profiles joined to auth.users, excluding admins, moderators, hospital/clinic staff, test personas and test/internal emails).",
  visitor_to_signup_rate:
    "New signups ÷ anonymous visitors in the same range. A ratio of two counts, not a tracked per-person conversion.",
  active_students: "Distinct students (non-internal accounts) with at least one clean event in the range.",
  returning_students: "Students with clean events on 2 or more distinct Central-time days in the range.",
  opportunity_views:
    "Clean opportunity_viewed events (list, detail page, dialog, map). Zero before the v2 tracking call sites shipped.",
  opportunity_page_views:
    "Clean page views of an opportunity detail page (/opportunities/:slug). Available for all history.",
  searches: "Clean opportunity_search events (debounced, one per settled query).",
  outbound_apply_clicks:
    "Clean outbound_apply_click events: a click from ClinicalHours to an opportunity's own website or application link. The core conversion.",
  apply_started: "Clean apply_started events (internal /apply flow) plus legacy apply_link_clicked.",
  saves: "saved_opportunities rows created in the range by students. Source of truth is the table, not events.",
  hours_logged: "Sum of hours on experience_entries created in the range by students.",
  hours_entries: "Count of experience_entries created in the range by students.",
  applications: "student_applications with submitted_at in the range, by students.",
  wau: "Weekly active students: distinct students with clean events in the 7 days ending at each bucket's end.",
  mau: "Monthly active students: distinct students with clean events in the 30 days ending at each bucket's end.",
  signups: "Student accounts created in each bucket.",
} as const;

export type DefinitionKey = keyof typeof DEFINITIONS;

export const ACQUISITION_NOTES = {
  channel:
    "Each clean session is reduced to its first event. Channel rules, in order: AI assistant, email, social, organic search, direct (no external referrer and no UTM), otherwise referral. OAuth returns, Stripe, previews and the site's own host are treated as direct.",
  signups:
    "Signups are attributed to the first touch of the account: the earliest non-bot event on any browser the student used, up to 1 day after signup. 'unknown' means no event was found, common for accounts created before v2 tracking.",
  ai_assistant:
    "Sessions whose first touch came from an AI assistant referrer or utm_source: ChatGPT, Perplexity, Copilot, Gemini, Claude, or another assistant.",
} as const;

export const FUNNEL_NOTES = {
  visitor:
    "Distinct browsers with clean events in the range. Steps are counted independently (not strictly ordered), so a later step can occasionally exceed an earlier one.",
  student:
    "The cohort of student accounts created in the range, followed forward: email confirmed (Google sign-ins are confirmed automatically, so this step is near 100% and says little), saved or logged hours within 7 days of signup, and any apply signal (outbound apply click, internal application, or the self-reported 'applied' checkbox).",
  guest: "Browsers that entered guest mode in the range, and how many of those browsers were later signed in.",
} as const;

export const SEGMENT_INFO: Record<string, { label: string; description: string }> = {
  new: { label: "New", description: "Joined in the last 14 days." },
  active: { label: "Active", description: "Last seen 7 or fewer days ago." },
  cooling: { label: "Cooling", description: "Last seen 8 to 30 days ago." },
  dormant: { label: "Dormant", description: "Last seen more than 30 days ago." },
  never: { label: "Never active", description: "No activity recorded more than 1 day after joining." },
};

export const CHANNEL_LABELS: Record<string, string> = {
  ai_assistant: "AI assistants",
  organic_search: "Organic search",
  direct: "Direct",
  referral: "Referral",
  social: "Social",
  email: "Email",
  internal: "Internal",
  unknown: "Unknown",
};

export const AI_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  perplexity: "Perplexity",
  copilot: "Copilot",
  gemini: "Gemini",
  claude: "Claude",
  other_ai: "Other assistants",
};
