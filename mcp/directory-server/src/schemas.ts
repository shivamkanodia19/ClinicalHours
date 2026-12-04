// Strict zod (v4) schemas for the 4 tools. Input schemas reject unknown keys.
// Output schemas are the exact key allowlist from spec 2.4 / docs/directory/read-api.md.
// zod v4 comes from the `zod-v4` alias because the SPA still pins zod 3 and mcp-handler 2 needs
// a Standard Schema with JSON Schema support (zod >= 4.2).
import { z } from "zod-v4";

export const CATEGORIES = ["hospital", "clinic", "community_health_center", "free_clinic", "hospice", "ems", "other"] as const;
export const STATUSES = ["accepting", "opening_soon", "rolling", "closed", "unknown"] as const;
export const PROGRAMS = ["general_volunteer", "student_volunteer", "teen_volunteer", "shadowing", "ems_ride_along"] as const;
export const CONFIDENCES = ["verified_partner", "verified_manual", "high", "medium", "low"] as const;
export const SOURCES = ["hospital_partner", "manual_review", "facility_website"] as const;
export const CLOSED_REASONS = ["paused", "cycle_ended", "not_offered"] as const;
/** facility: the source page is about this facility. system_wide: a system page that says it covers every location.
 *  unverified: only a system page was found and it does not name this facility, so no status is shown. */
export const SCOPES = ["facility", "system_wide", "unverified"] as const;
export const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO",
  "MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY",
  "PR","GU","VI","AS","MP",
] as const;

const stateCode = z
  .string()
  .trim()
  .length(2, "'state' must be a 2-letter US state code such as 'TX'.")
  .transform((s) => s.toUpperCase())
  .refine((s) => (US_STATES as readonly string[]).includes(s), "'state' must be a valid 2-letter US state or territory code such as 'TX'.")
  .describe("2-letter US state code, e.g. 'TX'.");

const isoDate = (name: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `'${name}' must be a date formatted YYYY-MM-DD.`)
    .refine((s) => {
      const d = new Date(`${s}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
    }, `'${name}' is not a real calendar date.`);

const categories = z
  .array(z.enum(CATEGORIES, { error: `Each category must be one of: ${CATEGORIES.join(", ")}.` }))
  .max(7)
  .describe("Facility types to include.");

export const SearchInput = z
  .object({
    query: z.string().trim().max(80, "'query' must be 80 characters or fewer.").optional().describe("Facility name only (e.g. \"Methodist\"). Put places in state/city/zip and program/status words in programs/statuses."),
    state: stateCode.optional(),
    city: z.string().trim().max(60, "'city' must be 60 characters or fewer.").optional().describe("City name. Requires 'state'."),
    zip: z.string().regex(/^\d{5}$/, "'zip' must be exactly 5 digits, e.g. '78701'.").optional().describe("5-digit US ZIP code."),
    radius_miles: z
      .number()
      .int("'radius_miles' must be a whole number.")
      .min(1, "'radius_miles' must be between 1 and 100.")
      .max(100, "'radius_miles' must be between 1 and 100.")
      .default(25)
      .describe("Search radius in miles, used with 'zip' or 'city'. Default 25."),
    categories: categories.optional(),
    statuses: z.array(z.enum(STATUSES, { error: `Each status must be one of: ${STATUSES.join(", ")}.` })).max(5).optional()
      .describe("Application statuses to include. accepting = taking applications now; opening_soon = has a future opening date; rolling = accepted year-round, no fixed deadline; closed = not taking applications; unknown = not confirmed."),
    programs: z.array(z.enum(PROGRAMS, { error: `Each program must be one of: ${PROGRAMS.join(", ")}.` })).max(5).optional()
      .describe("Program types to include."),
    max_min_age: z
      .number()
      .int("'max_min_age' must be a whole number.")
      .min(13, "'max_min_age' must be between 13 and 21.")
      .max(21, "'max_min_age' must be between 13 and 21.")
      .optional()
      .describe("Only facilities whose stated minimum age is at most this. Facilities with no stated age are included."),
    limit: z.number().int("'limit' must be a whole number.").min(1, "'limit' must be between 1 and 25.").max(25, "'limit' must be between 1 and 25.")
      .default(10).describe("Results per page, 1-25. Default 10."),
    cursor: z.string().max(64, "'cursor' is not valid; pass the 'next_cursor' value from the previous response unchanged.").optional()
      .describe("Opaque cursor from a previous response's next_cursor."),
  })
  .strict();

export const GetOpportunityInput = z
  .object({
    slug: z
      .string()
      .min(3, "'slug' must be 3-120 characters of lowercase letters, digits and hyphens.")
      .max(120, "'slug' must be 3-120 characters of lowercase letters, digits and hyphens.")
      .regex(/^[a-z0-9-]+$/, "'slug' must contain only lowercase letters, digits and hyphens, as returned by search_opportunities.")
      .describe("Facility slug from search_opportunities."),
  })
  .strict();

export const UpcomingInput = z
  .object({
    state: stateCode.optional(),
    from: isoDate("from").optional().describe("Range start, YYYY-MM-DD. Default today."),
    to: isoDate("to").optional().describe("Range end, YYYY-MM-DD. Default 60 days after 'from'. Max span 180 days."),
    categories: categories.optional(),
    limit: z.number().int("'limit' must be a whole number.").min(1, "'limit' must be between 1 and 25.").max(25, "'limit' must be between 1 and 25.")
      .default(10).describe("Results per page, 1-25. Default 10."),
    cursor: z.string().max(64, "'cursor' is not valid; pass the 'next_cursor' value from the previous response unchanged.").optional()
      .describe("Opaque cursor from a previous response's next_cursor."),
  })
  .strict();

export const DeepSearchInput = z
  .object({ query: z.string().trim().min(1, "'query' is required.").max(200, "'query' must be 200 characters or fewer.").describe("Free text, e.g. 'teen volunteer programs accepting now in Dallas, TX' or 'shadowing near 78701'.") })
  .strict();
export const DeepFetchInput = z
  .object({ id: GetOpportunityInput.shape.slug.describe("Facility slug (id) returned by search.") })
  .strict();

export const StatsInput = z.object({ state: stateCode.optional() }).strict();

// ---- outputs ----
const isoOrNull = z.string().nullable();
export const Application = z.object({
  status: z.enum(STATUSES),
  program: z.string().nullable(),
  opens_on: isoOrNull,
  closes_on: isoOrNull,
  closed_reason: z.enum(CLOSED_REASONS).nullable(),
  checked_on: isoOrNull,
  stale: z.boolean(),
  confidence: z.enum(CONFIDENCES).nullable(),
  source: z.enum(SOURCES).nullable(),
  scope: z.enum(SCOPES).nullable().describe("facility = page about this facility; system_wide = system page covering all locations; unverified = system page that does not name it (status unknown)."),
  evidence: z.string().max(200).nullable(),
  apply_url: z.string().nullable(),
  program_found: z.boolean(),
});
export const Summary = z.object({
  slug: z.string(),
  name: z.string(),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string()),
  city: z.string().nullable(),
  state: z.string().nullable(),
  distance_miles: z.number().nullable(),
  application: Application,
  min_age: z.number().nullable(),
  citation: z.string(),
  links: z.object({ clinicalhours: z.string(), facility_website: z.string().nullable(), system_volunteer_page: z.string().nullable().describe("System-wide volunteer page, only with unknown status."), volunteer_page: z.string().nullable() }),
});
const StatusCounts = z.object(Object.fromEntries(STATUSES.map((s) => [s, z.number()])) as Record<(typeof STATUSES)[number], z.ZodNumber>);
export const Suggestion = z.object({
  type: z.enum(["widen_radius", "drop_filter"]),
  radius_miles: z.number().optional(),
  filter: z.string().optional(),
  total: z.number(),
});
export const SearchOutput = z.object({
  results: z.array(Summary),
  total: z.number(),
  next_cursor: z.string().nullable(),
  as_of: z.string(),
  status_counts: StatusCounts,
  suggestions: z.array(Suggestion),
});
export const Program = z.object({
  program: z.string(),
  status: z.enum(STATUSES),
  opens_on: isoOrNull,
  closes_on: isoOrNull,
  checked_on: isoOrNull,
  confidence: z.enum(CONFIDENCES).nullable(),
  source: z.enum(SOURCES).nullable(),
  scope: z.enum(SCOPES).nullable(),
  evidence: z.string().max(200).nullable(),
  apply_url: z.string().nullable(),
  source_url: z.string().nullable(),
});
export const SCREENINGS = ["background_check", "drug_screen", "tb_test", "interview", "orientation", "health_screening"] as const;
export const IMMUNIZATIONS = ["flu", "mmr", "varicella", "hepatitis_b", "tdap", "covid"] as const;
/** What the facility's page asks of applicants. Every field is only present when the page states it. */
export const Requirements = z.object({
  ages: z.array(z.number().int()).describe("Ages named in an age rule on the page, e.g. [16] or [15, 18] when teen and adult programs differ."),
  hours: z.string().nullable().describe("Time commitment as worded on the page, e.g. 'a minimum of 50 hours within a 12-month time frame'."),
  shift: z.string().nullable().describe("Shift pattern as worded on the page, e.g. 'one 2-4 hour shift each week'."),
  references: z.number().int().nullable().describe("Number of references or letters asked for."),
  screening: z.array(z.enum(SCREENINGS)),
  immunizations: z.array(z.enum(IMMUNIZATIONS)),
  fee: z.string().nullable(),
  checked_on: isoOrNull,
  source_url: z.string().nullable(),
});
export const DetailOutput = z.object({
  opportunity: Summary.extend({
    programs: z.array(Program),
    status_history: z.array(z.object({ date: z.string(), status: z.enum(STATUSES) })).max(6),
    phone: z.string().nullable(),
    volunteer_email: z.string().nullable(),
    requirements: Requirements.nullable().describe(
      "Applicant requirements read automatically from the facility's page. Absent items are not stated there, not waived; confirm on the page."),
  }),
  calendar_url: z.string().nullable().describe("A calendar feed (.ics) with this facility's stated opening and closing dates, or null when it states none ahead. Offer it when the student wants a reminder."),
  as_of: z.string(),
});
export const UpcomingOutput = z.object({
  results: z.array(Summary),
  total: z.number(),
  next_cursor: z.string().nullable(),
  as_of: z.string(),
  calendar_url: z.string().describe("A calendar feed (.ics) the student can subscribe to in Google, Apple or Outlook Calendar to get reminders before these dates. Offer it when they want to be reminded."),
});
export const StatsOutput = z.object({
  scope: z.string(),
  facilities: z.number(),
  by_category: z.record(z.string(), z.number()),
  by_status: StatusCounts,
  checked_last_30_days_pct: z.number().nullable(),
  data_as_of: z.string(),
  status_method: z.string(),
});
