// Calendar feeds (RFC 5545): the no-account alternative to "notify me". A student subscribes once to
//   /calendar.ics?state=TX       every scheduled application opening in a state over the next 180 days
//   /calendar.ics?slug=<slug>    one facility's stated opening and closing dates
// and their calendar app refreshes it and reminds them. Read-only over the same 4 public RPCs as the MCP
// server; no user data is taken or stored. Responses are CDN-cached for 6 h (the directory refresh cadence).
import { detailOutput, SITE_ORIGIN, upcomingOutput, type Medium } from "./format.js";
import type { Repo } from "./repo.js";

const MS_DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const compact = (iso: string) => iso.replace(/-/g, "");
const MEDIUM: Medium = "other";
// Event links are opened from a calendar app, not an AI assistant, so they must not count as utm_medium=mcp.
const opportunityLink = (slug: string) => `${SITE_ORIGIN}/opportunities/${encodeURIComponent(slug)}?utm_source=calendar&utm_medium=ics`;

export interface CalEvent {
  uid: string; date: string; summary: string; description: string; url: string | null; alarmDaysBefore: number;
}

/** Escape a TEXT value (RFC 5545 3.3.11). */
export function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold a content line at 75 octets without splitting a UTF-8 character (RFC 5545 3.1). */
export function fold(line: string): string {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch, "utf8");
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildCalendar(name: string, events: CalEvent[], stamp: Date): string {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ClinicalHours//Application openings//EN", "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH", `X-WR-CALNAME:${icsText(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H",
  ];
  for (const e of events) {
    const next = isoDay(Date.parse(`${e.date}T00:00:00Z`) + MS_DAY);
    lines.push(
      "BEGIN:VEVENT", `UID:${e.uid}@clinicalhours.org`, `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(next)}`,
      `SUMMARY:${icsText(e.summary)}`, `DESCRIPTION:${icsText(e.description)}`, "TRANSP:TRANSPARENT",
      ...(e.url ? [`URL:${e.url}`] : []),
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(e.summary)}`, `TRIGGER:-P${e.alarmDaysBefore}D`, "END:VALARM",
      "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

const where = (city: string | null, state: string | null) => (city && state ? ` (${city}, ${state})` : state ? ` (${state})` : "");
const footer = "Dates are read from the facility's own website and can change. Confirm on its page before you plan around them.";

export async function stateEvents(repo: Repo, state: string | undefined, today: string): Promise<CalEvent[]> {
  const to = isoDay(Date.parse(`${today}T00:00:00Z`) + 180 * MS_DAY);
  const events: CalEvent[] = [];
  for (let offset = 0, page = 0; page < 4; page++) {
    const out = upcomingOutput(await repo.upcoming({ state, from: today, to, limit: 25, offset }), MEDIUM, today);
    for (const o of out.results) {
      const a = o.application;
      if (!a.opens_on || !o.slug) continue;
      const link = opportunityLink(o.slug);
      events.push({
        uid: `open-${o.slug}-${a.opens_on}`, date: a.opens_on, alarmDaysBefore: 1, url: link,
        summary: `Applications open: ${o.name}`,
        description: [
          `${o.name}${where(o.city, o.state)}${a.program ? `, ${a.program.replace(/_/g, " ")}` : ""}.`,
          a.evidence ? `From its website: "${a.evidence}"` : "",
          a.apply_url ? `Apply: ${a.apply_url}` : "", `Details: ${link}`, footer,
        ].filter(Boolean).join("\n"),
      });
    }
    if (!out.next_cursor) break;
    offset += 25;
  }
  return events;
}

export async function facilityEvents(repo: Repo, slug: string, today: string): Promise<{ name: string; events: CalEvent[] } | null> {
  const out = detailOutput(await repo.getOpportunity(slug), MEDIUM, today);
  if (!out) return null;
  const o = out.opportunity;
  const link = opportunityLink(o.slug || slug);
  const events: CalEvent[] = [];
  const seen = new Set<string>();
  for (const p of o.programs) {
    const prog = p.program.replace(/_/g, " ");
    const add = (kind: "open" | "close", date: string | null, alarm: number) => {
      if (!date || date < today || seen.has(`${kind}${date}`)) return;
      seen.add(`${kind}${date}`);
      events.push({
        uid: `${kind}-${slug}-${p.program}-${date}`, date, alarmDaysBefore: alarm, url: link,
        summary: `Applications ${kind === "open" ? "open" : "close"}: ${o.name}`,
        description: [
          `${o.name}${where(o.city, o.state)}, ${prog}.`,
          p.evidence ? `From its website: "${p.evidence}"` : "",
          p.apply_url ? `Apply: ${p.apply_url}` : "", `Details: ${link}`, footer,
        ].filter(Boolean).join("\n"),
      });
    };
    if (p.status === "opening_soon") add("open", p.opens_on, 1);
    if (p.status === "accepting" || p.status === "opening_soon") add("close", p.closes_on, 3);
  }
  return { name: o.name, events };
}

export function createCalendarHandler(deps: { repo: Repo | (() => Repo); now?: () => number }) {
  const now = deps.now ?? Date.now;
  const repo = () => (typeof deps.repo === "function" ? deps.repo() : deps.repo);
  const bad = (msg: string, status = 400) =>
    new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

  return async (req: Request): Promise<Response> => {
    if (req.method !== "GET" && req.method !== "HEAD") return bad("Method not allowed.", 405);
    const q = new URL(req.url).searchParams;
    const state = q.get("state")?.trim().toUpperCase() || undefined;
    const slug = q.get("slug")?.trim().toLowerCase() || undefined;
    if (state && !/^[A-Z]{2}$/.test(state)) return bad("'state' must be a 2-letter code, for example TX.");
    if (slug && !/^[a-z0-9-]{3,120}$/.test(slug)) return bad("'slug' must be 3-120 lowercase letters, digits and hyphens.");
    if (state && slug) return bad("Use either 'state' or 'slug', not both.");
    const today = isoDay(now());
    try {
      let name: string, events: CalEvent[];
      if (slug) {
        const f = await facilityEvents(repo(), slug, today);
        if (!f) return bad("No facility found for that slug.", 404);
        name = `${f.name}: application dates`;
        events = f.events;
      } else {
        name = `Clinical volunteering openings${state ? ` in ${state}` : ""} (ClinicalHours)`;
        events = await stateEvents(repo(), state, today);
      }
      const body = buildCalendar(name, events, new Date(now()));
      return new Response(req.method === "HEAD" ? null : body, {
        status: 200,
        headers: {
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": `inline; filename="clinicalhours-${slug ?? state?.toLowerCase() ?? "us"}.ics"`,
          "cache-control": "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400",
          "x-content-type-options": "nosniff",
        },
      });
    } catch {
      return bad("The directory is temporarily unavailable. Try again later.", 503);
    }
  };
}
