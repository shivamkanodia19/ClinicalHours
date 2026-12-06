import { cleanSubject, renderHtml, renderText } from "./layout.ts";
import { plainText } from "./format.ts";
import { fmtHours, hoursProgress, type SavedEvent } from "./policy.ts";
import type { EmailContent, EmailFooter, RenderedEmail } from "./types.ts";

/**
 * Templates. Each returns { subject, content }; buildEmail() turns that into HTML + plain text.
 * Edit the constants below to change the copy; nothing else needs to move.
 */

export interface Template {
  subject: string;
  content: EmailContent;
}

export function buildEmail(t: Template, footer: EmailFooter): RenderedEmail {
  const subject = cleanSubject(t.subject);
  return { subject, html: renderHtml(t.content, footer, subject), text: renderText(t.content, footer) };
}

// ---------------------------------------------------------------- (a) "We're back" announcement

/** Editable copy for the one-off announcement. Plain text only (it is escaped when rendered). */
export const BACK_ONLINE = {
  slug: "back-online-2026-12",
  subject: "ClinicalHours is back up",
  preheader: "The site was down while we rebuilt it. Here is what is new.",
  heading: "ClinicalHours is back",
  intro:
    "ClinicalHours was offline for a while while we rebuilt it. It's back up, your account and saved places are still there, and a few things are new:",
  bullets: [
    "Live volunteer status on listings, plus an updated directory of opportunities. A bot pulls in data from clinics across the country, so you can find opportunities in one place.",
    "An hours tracker with goals, so you can see how far along you are.",
    "A journal for the moments from your shifts you will want for essays and interviews.",
    "Imports, if you already track hours or places somewhere else.",
    "It also works inside ChatGPT and Claude, if you would rather ask for places near you in plain language. Just ask it to pull from clinicalhours.org.",
  ],
  button: "Sign in now",
  closing: [] as string[],
};

export function announcementBackOnline(firstName: string, siteUrl: string): Template {
  const c = BACK_ONLINE;
  return {
    subject: c.subject,
    content: {
      preheader: c.preheader,
      heading: c.heading,
      paragraphs: [`Hi ${firstName},`, c.intro],
      bullets: c.bullets,
      button: { label: c.button, url: `${siteUrl}/auth` },
      closing: c.closing,
    },
  };
}

/** A free-form announcement written by an admin (subject + plain-text body; blank lines split paragraphs). */
export function announcementCustom(firstName: string, subject: string, body: string, siteUrl: string, button?: { label: string; path: string }): Template {
  const merged = body.replace(/\{\{\s*first_name\s*\}\}/gi, () => firstName);
  // Line breaks inside a paragraph are kept so "- " lists survive; the layout joins plain lines.
  const paragraphs = merged.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return {
    subject: subject.replace(/\{\{\s*first_name\s*\}\}/gi, () => firstName),
    content: {
      preheader: plainText(paragraphs[0] ?? "").replace(/\s+/g, " ").slice(0, 90),
      heading: subject.replace(/\{\{\s*first_name\s*\}\}/gi, () => firstName).slice(0, 120),
      paragraphs,
      formatted: true,
      button: button ? { label: button.label, url: `${siteUrl}${button.path}` } : undefined,
    },
  };
}

// ---------------------------------------------------------------- (b) follow-up / deadline reminder

export interface ReminderItem {
  name: string;
  /** YYYY-MM-DD */
  date: string;
}

const prettyDate = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};

export function reminderEmail(firstName: string, followUps: ReminderItem[], deadlines: ReminderItem[], siteUrl: string): Template {
  const total = followUps.length + deadlines.length;
  const only = followUps.length + deadlines.length === 1 ? (followUps[0] ?? deadlines[0]) : null;
  const subject = only
    ? `${followUps.length ? "Follow up with" : "Deadline for"} ${only.name}`
    : `${total} things coming up on your tracker`;
  const bullets = [
    ...followUps.map((i) => `Follow up with ${i.name} (planned for ${prettyDate(i.date)})`),
    ...deadlines.map((i) => `${i.name}: deadline ${prettyDate(i.date)}`),
  ];
  return {
    subject,
    content: {
      preheader: bullets[0]?.slice(0, 90) ?? "From your ClinicalHours tracker",
      heading: total === 1 ? "One reminder from your tracker" : "Coming up on your tracker",
      paragraphs: [`Hi ${firstName},`, total === 1 ? "You set this date in your tracker:" : "You set these dates in your tracker:"],
      bullets,
      button: { label: "Open your tracker", url: `${siteUrl}/tracker` },
    },
  };
}

// ---------------------------------------------------------------- (c) weekly digest

export interface DigestData {
  hoursLogged: number;
  hoursGoal: number | null;
  followUps: number;
  openingsNear: number;
  city: string | null;
}

export function weeklyDigest(firstName: string, d: DigestData, siteUrl: string): Template {
  const hp = hoursProgress(d.hoursLogged, d.hoursGoal);
  const bullets: string[] = [];
  if (hp.goal) bullets.push(`${fmtHours(hp.logged)} of ${fmtHours(hp.goal)} hours logged (${hp.percent}%).`);
  else if (hp.logged > 0) bullets.push(`${fmtHours(hp.logged)} hours logged so far.`);
  if (d.followUps > 0) bullets.push(`${d.followUps} ${d.followUps === 1 ? "place" : "places"} to follow up on.`);
  if (d.openingsNear > 0)
    bullets.push(`${d.openingsNear} ${d.openingsNear === 1 ? "place" : "places"} accepting volunteers${d.city ? ` near ${d.city}` : ""}.`);
  return {
    subject: "Your week on ClinicalHours",
    content: {
      preheader: bullets[0] ?? "Your hours, follow-ups and openings",
      heading: "Your week",
      paragraphs: [`Hi ${firstName}, here is your week so far.`],
      bullets,
      button: { label: "Open your dashboard", url: `${siteUrl}/dashboard` },
    },
  };
}

// ---------------------------------------------------------------- (d) new openings near you

export interface OpeningPlace {
  name: string;
  city: string | null;
  state: string | null;
  /** accepting | rolling | opening_soon */
  status: string;
  slug: string;
}

const STATUS_WORDS: Record<string, string> = { accepting: "accepting volunteers", rolling: "rolling applications", opening_soon: "opening soon" };

export function openingsEmail(firstName: string, city: string, places: OpeningPlace[], siteUrl: string): Template {
  const shown = places.slice(0, 5);
  return {
    subject: `Volunteer openings near ${city}`,
    content: {
      preheader: `${shown.length} ${shown.length === 1 ? "place" : "places"} near ${city}, from each place's own page`,
      heading: `Openings near ${city}`,
      paragraphs: [`Hi ${firstName},`, `These places near ${city} are taking volunteers or opening soon:`],
      bullets: shown.map((p) => `${p.name}${p.city ? `, ${p.city}` : ""} (${STATUS_WORDS[p.status] ?? p.status})`),
      button: { label: "See them on ClinicalHours", url: `${siteUrl}/opportunities` },
      closing: ["Status comes from each place's own page and may have changed since we last checked. Check before you apply."],
    },
  };
}

// ---------------------------------------------------------------- (f) a place you saved is taking applications

const cleanName = (n: string) => n.replace(/_/g, " ").replace(/\s{2,}/g, " ").trim() || "A place you saved";

function savedLine(e: SavedEvent): string {
  const where = e.location ? `, ${e.location}` : "";
  const checked = `We checked their page on ${prettyDate(e.checked_on)}.`;
  if (e.to_status === "opening_soon") {
    return `${cleanName(e.name)}${where}: opening soon${e.opens_on ? `, around ${prettyDate(e.opens_on)}` : ""}. ${checked}`;
  }
  const how = e.to_status === "rolling" ? "taking applications on a rolling basis" : "taking applications";
  return `${cleanName(e.name)}${where}: ${how}. ${checked}`;
}

/** shown: the places to list (see batchForEmail). Several places for one student go in one email. */
export function savedAlertEmail(firstName: string, shown: SavedEvent[], more: number, siteUrl: string): Template {
  const total = shown.length + more;
  const one = total === 1 ? shown[0] : null;
  const soon = one?.to_status === "opening_soon";
  const subject = one
    ? soon
      ? `${cleanName(one.name)} is opening soon`
      : `${cleanName(one.name)} is taking applications`
    : `${total} places you saved have news`;
  const bullets = shown.map(savedLine);
  if (more > 0) bullets.push(`And ${more} more. They are on your dashboard.`);
  const slugOk = one && /^[a-z0-9-]+$/.test(one.slug);
  const placeUrl = slugOk ? `${siteUrl}/opportunities/${one.slug}` : `${siteUrl}/tracker`;
  return {
    subject,
    content: {
      preheader: bullets[0]?.slice(0, 90) ?? "A place you saved changed",
      heading: one ? (soon ? "A place you saved is opening soon" : "A place you saved is taking applications") : "News on places you saved",
      paragraphs: [`Hi ${firstName},`, one ? "You asked us to tell you about this place:" : "You asked us to tell you about these places:"],
      bullets,
      button: one ? { label: "See how to apply", url: placeUrl } : { label: "See your saved places", url: `${siteUrl}/tracker` },
      closing: [
        "We check each site's own page. Confirm on their site before you apply.",
        ...(one ? [] : ["To stop alerts for one place, turn off its bell in your tracker."]),
      ],
      quietLink: one && slugOk ? { label: "Stop alerts for this place", url: `${placeUrl}?alerts=off` } : undefined,
    },
  };
}

// ---------------------------------------------------------------- (e) email verification (transactional)

export function verificationEmail(firstName: string, verifyUrl: string): Template {
  return {
    subject: "Confirm your email for ClinicalHours",
    content: {
      preheader: "One click and your account is confirmed.",
      heading: "Confirm your email",
      paragraphs: [
        `Hi ${firstName},`,
        "Thanks for signing up. Confirm this is your email address and you are all set.",
      ],
      button: { label: "Confirm my email", url: verifyUrl },
      closing: ["This link works for 24 hours. If you did not create an account, you can ignore this email."],
    },
  };
}

/** Password reset link. Says nothing about the account beyond what the person asked for. */
export function passwordResetEmail(resetUrl: string): Template {
  return {
    subject: "Reset your ClinicalHours password",
    content: {
      preheader: "Use this link to set a new password. It works for 1 hour.",
      heading: "Set a new password",
      paragraphs: ["Someone asked to reset the password for your ClinicalHours account. If that was you, use the link below."],
      button: { label: "Set a new password", url: resetUrl },
      closing: [
        "This link works for 1 hour and only once. If you did not ask for it, ignore this email. Your password stays the same.",
        "Signed up with Google? You do not need a password. Use Continue with Google on the sign-in page.",
      ],
    },
  };
}

/** Footer for account mail: no unsubscribe, still says why. */
export function transactionalFooter(): EmailFooter {
  return { reason: "You are getting this because of activity on your ClinicalHours account." };
}
