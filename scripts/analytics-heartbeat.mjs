// Daily analytics heartbeat. Calls the public RPC analytics_heartbeat() (counts for the last 48 hours, anon key only)
// and fails when tracking looks broken. Run by .github/workflows/analytics-heartbeat.yml.
//
//   node scripts/analytics-heartbeat.mjs
//   env: SUPABASE_URL, SUPABASE_ANON_KEY (both public values), optional OUT_FILE (issue body, written on failure)

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Sign-up tracking may undercount (ad blockers, closed tabs) but not by more than half. */
export const SIGNUP_EVENT_TOLERANCE = 0.5;
/** Below this many sign-ups the ratio is noise, so it is not checked. */
export const MIN_SIGNUPS_TO_COMPARE = 4;

/**
 * Decide whether the last 48 hours look healthy.
 * @param {{page_views:number, events:number, events_all:number, signups:number, signup_events:number}} c counts from analytics_heartbeat()
 * @returns {{ok:boolean, problems:string[]}}
 */
export function decideHeartbeat(c) {
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const pageViews = n(c?.page_views);
  const events = n(c?.events);
  const eventsAll = n(c?.events_all);
  const signups = n(c?.signups);
  const signupEvents = n(c?.signup_events);
  const problems = [];

  if (pageViews === 0) {
    problems.push(
      eventsAll === 0
        ? "No events of any kind were stored in the last 48 hours. Tracking, the `track` function or the database is down."
        : `No clean page views in the last 48 hours (${eventsAll} rows stored, all flagged as bot, internal or duplicate). Either traffic stopped or the bot filter is catching everything.`,
    );
  } else if (events === 0) {
    problems.push("Page views exist but no other clean events were recorded in the last 48 hours.");
  }

  if (signups >= MIN_SIGNUPS_TO_COMPARE && signupEvents < Math.ceil(signups * SIGNUP_EVENT_TOLERANCE)) {
    problems.push(
      `${signups} accounts were created in the last 48 hours but only ${signupEvents} sign-up events were recorded (tolerance: at least ${Math.ceil(signups * SIGNUP_EVENT_TOLERANCE)}). Sign-up tracking is probably broken.`,
    );
  }

  return { ok: problems.length === 0, problems };
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error("SUPABASE_URL and SUPABASE_ANON_KEY are required");
    process.exit(2);
  }
  let counts;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/analytics_heartbeat`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    counts = await res.json();
  } catch (e) {
    // The check itself could not run (project paused, RPC missing, network): that is also an outage worth an issue.
    const msg = `The heartbeat call to the database failed: ${e instanceof Error ? e.message : String(e)}. The project may be paused or unreachable.`;
    console.error(msg);
    if (process.env.OUT_FILE) writeFileSync(process.env.OUT_FILE, `${msg}\n`);
    process.exit(1);
  }
  console.log(JSON.stringify(counts));
  const verdict = decideHeartbeat(counts);
  if (verdict.ok) {
    console.log("analytics heartbeat ok");
    return;
  }
  const body = [
    "The daily analytics heartbeat found a problem (last 48 hours):",
    "",
    ...verdict.problems.map((p) => `- ${p}`),
    "",
    "Counts: " + JSON.stringify(counts),
    "",
    "Check the `track` edge function logs, the Supabase project status and docs/product/2026-12-usage-analysis.md section 8.",
  ].join("\n");
  console.error(body);
  if (process.env.OUT_FILE) writeFileSync(process.env.OUT_FILE, `${body}\n`);
  process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
