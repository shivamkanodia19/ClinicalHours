// GENERATED COPY of crawler/src/types.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
import type { Requirements } from "./classify/requirements.ts";
// Shared types and constants for the freshness pipeline. Enum values mirror the public.* enums.
export type AppStatus = "accepting" | "opening_soon" | "rolling" | "closed" | "unknown";
export type Confidence = "verified_partner" | "verified_manual" | "high" | "medium" | "low";
export type ProgramKind =
  | "general_volunteer" | "student_volunteer" | "teen_volunteer" | "shadowing" | "ems_ride_along" | "other";
export type ClosedReason = "paused" | "cycle_ended" | "not_offered";
export type Scope = "facility" | "system";
export type DiscoveredVia = "seed_application_links" | "homepage_anchor" | "path_probe" | "sitemap" | "manual";

export interface Link { href: string; text: string }

/** Bump on ANY rule change; pages classified by an older version are reclassified even if the hash is unchanged. */
export const CLASSIFIER_VERSION = "2026-12-21.1";

export interface ClassifyResult {
  status: AppStatus;
  program: ProgramKind;
  opens_on: string | null;   // YYYY-MM-DD
  closes_on: string | null;
  min_age: number | null;
  /** What the page asks of applicants (age, hours, references, screening). Null when it states none. */
  requirements: Requirements | null;
  apply_url: string | null;
  /** The volunteer office's email when the page gives one that is plainly theirs (see classify/contact.ts). */
  volunteer_email: string | null;
  volunteer_email_source: "mailto" | "text" | null;
  platform: string | null;
  evidence: string | null;   // <= 200 chars
  confidence: Confidence;
  closed_reason: ClosedReason | null;
  /** True when CLOSED and OPEN (or ROLLING) signals disagree: status is unknown and the page goes to review. */
  conflict: boolean;
  /** Short machine-readable trail of which rules fired (debugging, golden-set diagnosis). */
  reasons: string[];
}

export const BOT_NAME = "ClinicalHoursBot";
/**
 * The contact address is NOT hardcoded: the owner sets CRAWLER_CONTACT in the environment (local shell or
 * the GitHub Actions variable). Without it the UA still identifies the bot and links the bot page, and run.ts
 * refuses a non-dry-run crawl.
 */
export const CONTACT = ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CRAWLER_CONTACT ?? "").trim();
export const USER_AGENT = `${BOT_NAME}/1.0 (+https://www.clinicalhours.org/bot${CONTACT ? `; ${CONTACT}` : ""})`;

export const MIN_GAP_MS = 1000;           // >= 1 s between requests to one host (owner cap: 1 req/s/host)
export const MAX_CONCURRENCY = 8;         // global in-flight requests
export const MAX_CRAWL_DELAY_S = 120;
export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const BLOCK_DAYS = 30;
