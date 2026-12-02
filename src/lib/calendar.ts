// Generate .ics calendar file content
export interface CalendarEvent {
  title: string;
  description?: string;
  location?: string;
  startDate: Date;
  endDate?: Date;
  url?: string;
}

function formatDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

export function generateIcsContent(event: CalendarEvent): string {
  const uid = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}@clinicalhours.com`;
  const startDate = formatDate(event.startDate);
  const endDate = event.endDate
    ? formatDate(event.endDate)
    : formatDate(new Date(event.startDate.getTime() + 60 * 60 * 1000)); // Default 1 hour duration

  let description = event.description || "";
  if (event.url) {
    description += description ? "\\n\\n" : "";
    description += `Website: ${event.url}`;
  }

  const icsLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ClinicalHours//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatDate(new Date())}`,
    `DTSTART:${startDate}`,
    `DTEND:${endDate}`,
    `SUMMARY:${escapeIcs(event.title)}`,
  ];

  if (event.location) {
    icsLines.push(`LOCATION:${escapeIcs(event.location)}`);
  }

  if (description) {
    icsLines.push(`DESCRIPTION:${escapeIcs(description)}`);
  }

  if (event.url) {
    icsLines.push(`URL:${event.url}`);
  }

  // Alert at the event time, so the calendar app nudges them without us sending anything.
  icsLines.push(
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(event.title)}`,
    "TRIGGER:PT0S",
    "END:VALARM",
  );

  icsLines.push("END:VEVENT", "END:VCALENDAR");

  return icsLines.join("\r\n");
}

export function downloadIcsFile(event: CalendarEvent, filename?: string): void {
  const content = generateIcsContent(event);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename || `${event.title.replace(/[^a-z0-9]/gi, "-")}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

// Helper to create a reminder event for an opportunity
export function createOpportunityReminder(
  opportunityName: string,
  reminderDate: Date,
  location?: string,
  description?: string,
  website?: string
): CalendarEvent {
  return {
    title: `Follow up: ${opportunityName}`,
    description: description
      ? `Clinical Opportunity Reminder\n\n${description}`
      : `Reminder to follow up on your clinical opportunity at ${opportunityName}`,
    location,
    startDate: reminderDate,
    url: website,
  };
}

// ── Recurring shifts ────────────────────────────────────────────────────────

export interface WeeklyShiftEvent {
  /** Stable id (the schedule's id), so re-importing updates the same calendar event. */
  id: string;
  place: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
  /** "YYYY-MM-DD" of the first occurrence (a date that falls on `weekday`). */
  firstDate: string;
  /** "HH:MM" or "HH:MM:SS". Without it the event is timed at DEFAULT_SHIFT_START (5 PM). */
  startTime: string | null;
  hours: number;
  /** Last day of the recurrence, "YYYY-MM-DD", or null for no end. */
  untilDate: string | null;
  /** Where the alert takes the student, e.g. `${SITE_URL}/hours?confirm=1`. */
  logUrl: string;
}

const ICS_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const compactDate = (iso: string) => iso.slice(0, 10).replace(/-/g, "");

function plusDays(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** Local date-time without a zone ("floating"): a weekly shift stays at the same wall-clock time across DST. */
function floating(iso: string, minutes: number): string {
  const day = plusDays(iso, Math.floor(minutes / 1440));
  const mins = ((minutes % 1440) + 1440) % 1440;
  return `${compactDate(day)}T${String(Math.floor(mins / 60)).padStart(2, "0")}${String(mins % 60).padStart(2, "0")}00`;
}

/** RFC 5545 line folding: no line longer than 75 octets. */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** Without a start time the event is a timed one at 5 PM, so the end-of-shift alert still fires at a sensible hour. */
export const DEFAULT_SHIFT_START = "17:00";

/** False when the recurrence ends before its first date: such a file would be malformed (UNTIL before DTSTART). */
export function weeklyShiftHasOccurrence(ev: Pick<WeeklyShiftEvent, "firstDate" | "untilDate">): boolean {
  return !ev.untilDate || ev.untilDate.slice(0, 10) >= ev.firstDate.slice(0, 10);
}

/**
 * One repeating weekly event for a recurring shift, with an alert at the end of the shift titled
 * "Log your shift at {place}" that links to the hours page. Opening the .ics adds it to the student's own calendar.
 * Returns "" when the schedule has no shift left (its end date is before the first date): never emits a bad file.
 */
export function generateWeeklyShiftIcs(ev: WeeklyShiftEvent, now: Date = new Date()): string {
  if (!weeklyShiftHasOccurrence(ev)) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(ev.startTime || DEFAULT_SHIFT_START);
  const start = m ? Number(m[1]) * 60 + Number(m[2]) : 17 * 60;
  const alertTitle = `Log your shift at ${ev.place}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ClinicalHours//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:shift-${ev.id}@clinicalhours.org`,
    `DTSTAMP:${formatDate(now)}`,
    `DTSTART:${floating(ev.firstDate, start)}`,
    `DTEND:${floating(ev.firstDate, start + Math.round(ev.hours * 60))}`,
  ];
  const until = ev.untilDate ? `${compactDate(ev.untilDate)}T235959` : null;
  lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[ev.weekday]}${until ? `;UNTIL=${until}` : ""}`);
  lines.push(
    `SUMMARY:${escapeIcs(`Shift at ${ev.place}`)}`,
    `DESCRIPTION:${escapeIcs(`${alertTitle}: ${ev.logUrl}`)}`,
    `URL:${ev.logUrl}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(alertTitle)}`,
    "TRIGGER;RELATED=END:PT0S",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  );
  return lines.map(fold).join("\r\n");
}

/** Downloads the .ics. Returns false (and downloads nothing) when the schedule has no shift left. */
export function downloadWeeklyShiftIcs(ev: WeeklyShiftEvent): boolean {
  const ics = generateWeeklyShiftIcs(ev);
  if (!ics) return false;
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `shift-${ev.place.replace(/[^a-z0-9]/gi, "-").replace(/-+/g, "-").slice(0, 40)}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
