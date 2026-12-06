/**
 * Copy for /clinical-hours-tracker, shared by the page (src/pages/ClinicalHoursTrackerLanding.tsx) and the
 * build-time prerender (scripts/prerender-seo.ts) so the two can't drift. This page owns "how to log / track /
 * document clinical hours for med school" (docs/seo/keyword-map.md).
 */
export const TRACKER_PATH = "/clinical-hours-tracker";
export const TRACKER_TITLE = "How to Log Clinical Hours for Med School (Free Tracker)";
export const TRACKER_HEADING = "Log your clinical hours for med school before you forget them";
export const TRACKER_DESCRIPTION =
  "Log each shift's date, hours, site, supervisor and a note, then export a summary for AMCAS, AACOMAS or CASPA. Free tracker, no account needed.";

/** Fields come straight from the HourTracker log form. */
export const TRACKER_SESSION_FIELDS: Array<{ title: string; text: string }> = [
  {
    title: "Organization",
    text: "Type the hospital or clinic, or link a place you saved so it lines up with your dashboard.",
  },
  {
    title: "Date and hours",
    text: "One entry per shift, in decimal hours (3.5, not 3:30). Totals update as you go.",
  },
  {
    title: "Activity type",
    text: "Clinical volunteering, shadowing, paid clinical work, research and more. Each maps to an AMCAS experience type.",
  },
  {
    title: "Supervisor",
    text: "Who you worked with. You'll need a contact for each experience on your application.",
  },
  {
    title: "Notes",
    text: "A line or two about what you did. This is what you'll write your descriptions from later.",
  },
  {
    title: "Totals and charts",
    text: "Total hours, hours by type and a calendar heatmap. You can search or filter any session.",
  },
];

export const TRACKER_FAQ: Array<{ q: string; a: string }> = [
  {
    q: "How do I log clinical hours for medical school?",
    a: "Write down each shift the day you do it: the date, hours, organization, your role, a supervisor who can confirm it and a line about what you did. AMCAS asks for total hours, dates and a contact person for each experience, so a per-shift log makes those easy to add up.",
  },
  {
    q: "How do I document clinical hours?",
    a: "Keep a dated log with a supervisor contact for each experience. AMCAS does not ask you to upload timesheets, but it does ask for a contact person for each experience, so keep your hours accurate and the contact's details current.",
  },
  {
    q: "Is the clinical hours tracker really free?",
    a: "Yes. Logging sessions, totals, the category breakdown, the activity heatmap and both exports (AMCAS summary and CSV) are free. Premium adds structured reflections and writing tools, but you never need it to track or export hours.",
  },
  {
    q: "Do I need an account?",
    a: "No. Without an account your sessions are saved in your current browser. Create a free account to save them to your profile so they follow you across devices.",
  },
  {
    q: "Can I use the export for AACOMAS or CASPA?",
    a: "Yes. The summary is plain text grouped by organization, with hours, dates, session counts and supervisors, and the CSV has one row per session. Those are the details AMCAS, AACOMAS and CASPA all ask for, so you can copy from either into any of them. Experience types follow AMCAS names, so check each service's own categories and character limits.",
  },
  {
    q: "What should count as clinical hours?",
    a: "Generally, clinical experience means direct interaction with patients, such as volunteering in an emergency department, working as a scribe, EMT or CNA, or hospice companionship. Shadowing is usually counted separately. Log it with its own activity type. Schools and programs define these differently, so check their guidance.",
  },
  {
    q: "Does ClinicalHours verify my hours?",
    a: "No. You are responsible for reporting accurate hours. Recording a supervisor for each experience makes it easy to list a contact who can confirm them.",
  },
  {
    q: "Where do I find opportunities to log?",
    a: "Search clinical volunteering, shadowing and other opportunities near you on ClinicalHours, save the ones you contact, and link them when you log a session.",
  },
];
