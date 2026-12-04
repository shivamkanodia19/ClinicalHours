// GENERATED COPY of crawler/src/classify/guards.ts by scripts/sync-check-listing.mjs. Do not edit; change the crawler file and re-run the script.
// Post-classification precision guards (audit 2026-12-02). A status needs a quote that is about volunteering or
// shadowing (a nurse pre-residency or internship window on a careers page says nothing about volunteering), and a
// positive one must not already be in the past. Pure; may only move a result to 'unknown'.
import type { ClassifyResult } from "../types.ts";
import { PLATFORMS } from "./platforms.ts";

const POSITIVE = new Set(["accepting", "opening_soon", "rolling"]);
const KNOWN = new Set(["accepting", "opening_soon", "rolling", "closed"]);
const CAREER_PATH = /\/(?:careers?|jobs?|employment|work-with-us|join-our-team|nursing-careers?)(?:[/.?_-]|$)/i;
const CAREER_WORDS = /\b(?:nurs(?:e|es|ing) (?:residen|pre-?residen|extern)|residency|externship|job (?:openings?|postings?)|employment|internships?)\b/i;
const VOLUNTEER_WORDS = /volunteer|shadow|ride[- ]?along/i;
// Volunteer-only software (Volgistics, VSys, GivePulse...): a link to it is a volunteer application by definition, wherever the page sits.
const VOLUNTEER_PLATFORMS = new Set(PLATFORMS.filter((p) => !p.weak).map((p) => p.id));
const ALWAYS = /always|year[- ]round|ongoing|rolling|any ?time|continu/i;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** True when every "Month YYYY" in the quote is a month that has already ended (and the quote names no standing intake). */
export function quoteIsPast(quote: string, fetchedOn: string): boolean {
  if (ALWAYS.test(quote)) return false;
  const ends: string[] = [];
  const re = new RegExp(`\\b(${MONTHS.join("|")})\\.?(?:\\s+\\d{1,2}(?:st|nd|rd|th)?,?)?\\s+(20\\d{2})\\b`, "gi");
  for (const m of quote.matchAll(re)) {
    const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const last = new Date(Date.UTC(Number(m[2]), mo, 0)).toISOString().slice(0, 10);   // last day of that month
    ends.push(last);
  }
  return ends.length > 0 && ends.every((d) => d < fetchedOn);
}

/** Job boards: a link there is a job application, never a volunteer or shadowing one. */
const JOB_BOARD = /^https?:\/\/(?:[\w-]+\.)*(?:workable\.com|greenhouse\.io|icims\.com|taleo\.net|jobvite\.com|lever\.co|smartrecruiters\.com|myworkdayjobs\.com|paylocity\.com|paycomonline\.net|ultipro\.com|ukg\.com|applicantpro\.com|governmentjobs\.com|indeed\.com|linkedin\.com|brassring\.com|peopleadmin\.com|inforcloudsuite\.com|healthcaresource\.com)(?:[/:?]|$)/i;

export function applyGuards(res: ClassifyResult, url: string, fetchedOn: string): ClassifyResult {
  if (res.apply_url && JOB_BOARD.test(res.apply_url)) { res.apply_url = null; res.reasons.push("guard:job_board_link"); }
  if (!KNOWN.has(res.status)) return res;
  const ev = res.evidence ?? "";
  let path = url;
  try { path = new URL(url).pathname; } catch { /* keep the raw string */ }
  let why: string | null = null;
  const volunteerBasis = res.reasons.some((r) => /^rolling:(?:own_)?platform:/.test(r) && VOLUNTEER_PLATFORMS.has(r.split(":").pop() as string));
  if (!VOLUNTEER_WORDS.test(ev) && !volunteerBasis && (CAREER_PATH.test(path) || CAREER_WORDS.test(ev))) why = "guard:career_context";
  else if (POSITIVE.has(res.status) && res.status !== "opening_soon" && quoteIsPast(ev, fetchedOn)) why = "guard:past_dated_window";
  if (!why) return res;
  res.reasons.push(why, `was:${res.status}`);
  res.status = "unknown"; res.confidence = "low"; res.evidence = null;
  res.opens_on = null; res.closes_on = null; res.closed_reason = null;
  return res;
}
