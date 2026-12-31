/** Pure helpers for the Admin > Email delivery section. */

export interface CampaignRow {
  kind: string;
  campaign: string;
  subject: string | null;
  total: number;
  delivered: number;
  bounced: number;
  complained: number;
  failed: number;
  /** Accepted by the provider, no delivery report yet. */
  waiting: number;
  last_sent: string | null;
  /** Opened at least once (Resend's open pixel; an estimate, Apple Mail opens everything). */
  opened?: number;
  /** Clicked a link at least once (scanner clicks not counted). */
  clicked?: number;
  /** Used the site within 7 days after the email (any tracked visit while signed in). */
  visited?: number;
}

export interface Budget {
  limit: number;
  reserve: number;
  sentToday: number;
  left: number | null;
}

/** Stop sending above these (the email plan's rule: bounces about 2%; complaints 0.1% is the Gmail guideline, 0.3% the hard line). */
export const BOUNCE_STOP = 0.02;
export const COMPLAINT_STOP = 0.003;

export const rate = (part: number, total: number): number => (total > 0 ? part / total : 0);

export function pct(r: number): string {
  const v = r * 100;
  return `${v > 0 && v < 10 ? v.toFixed(1) : Math.round(v)}%`;
}

export type Health = "ok" | "stop" | "unknown";

/** "stop" when bounces or complaints are over the line. "unknown" when nothing has reported back yet. */
export function campaignHealth(c: Pick<CampaignRow, "total" | "bounced" | "complained" | "waiting">): Health {
  if (c.total <= 0 || c.waiting >= c.total) return "unknown";
  if (rate(c.bounced, c.total) > BOUNCE_STOP || rate(c.complained, c.total) > COMPLAINT_STOP) return "stop";
  return "ok";
}

const KIND_LABEL: Record<string, string> = {
  announcement: "Announcement",
  reminder: "Reminders",
  digest: "Weekly summary",
  openings: "New places",
  saved_alert: "Saved-place alerts",
  verification: "Email confirmation",
  password_reset: "Password reset",
};

/** Row title: the subject for a campaign, the kind for account mail and recurring mail. */
export function campaignLabel(c: Pick<CampaignRow, "kind" | "subject">): string {
  const kind = KIND_LABEL[c.kind] ?? c.kind;
  return c.kind === "announcement" && c.subject ? `${kind}: ${c.subject}` : kind;
}

export function budgetLine(b: Budget): string {
  if (b.left === null) return `Daily limit ${b.limit}. Today's count is not available.`;
  return `${b.sentToday} of ${b.limit} sent today (UTC). ${b.left} left for campaigns and alerts; ${b.reserve} are kept for password resets and confirmations.`;
}

/** One recipient row behind a Delivery table row (email_campaign_recipients). */
export interface RecipientRow {
  id: string;
  email: string | null;
  full_name: string | null;
  status: string;
  bounce_type: string | null;
  error: string | null;
  attempts: number;
  claimed_at: string;
  event_at: string | null;
  provider_id: string | null;
  first_opened_at?: string | null;
  opens?: number;
  first_clicked_at?: string | null;
  clicks?: number;
  /** First visit to the site (signed in) within 7 days after the email. */
  visited_at?: string | null;
  page_views?: number;
}

export type RecipientFilter = "all" | "delivered" | "bounced" | "complained" | "sent" | "failed";

/** Filter chips with the count each one has, from the summary row. Empty ones are left out (All always shows). */
export function recipientFilters(c: CampaignRow): Array<{ key: RecipientFilter; label: string; count: number }> {
  const all: Array<{ key: RecipientFilter; label: string; count: number }> = [
    { key: "all", label: "All", count: c.total + c.failed },
    { key: "delivered", label: "Delivered", count: c.delivered },
    { key: "bounced", label: "Bounced", count: c.bounced },
    { key: "complained", label: "Spam reports", count: c.complained },
    { key: "sent", label: "No report yet", count: c.waiting },
    { key: "failed", label: "Failed", count: c.failed },
  ];
  return all.filter((f) => f.key === "all" || f.count > 0);
}

/** Plain words for one recipient's status, with the detail that explains it. */
export function recipientStatus(r: Pick<RecipientRow, "status" | "bounce_type" | "error" | "attempts">): {
  label: string;
  tone: "success" | "warning" | "muted";
  detail: string;
} {
  switch (r.status) {
    case "delivered":
      return { label: "Delivered", tone: "success", detail: "" };
    case "bounced": {
      const t = (r.bounce_type ?? "").toLowerCase();
      const detail =
        t === "permanent" ? "Hard bounce: the address does not exist or refuses mail. It is on the do-not-mail list."
        : t === "transient" ? "Soft bounce: a full mailbox or a short outage. We may mail it again."
        : t === "suppressed" ? "Resend refused to send: the address bounced or reported spam before."
        : "Bounced. Open it in Resend for the reason.";
      return { label: "Bounced", tone: "warning", detail };
    }
    case "complained":
      return { label: "Reported spam", tone: "warning", detail: "Marked as spam. It is on the do-not-mail list." };
    case "failed":
      return { label: "Failed", tone: "warning", detail: `Not sent${r.error ? `: ${r.error}` : ""} (${r.attempts} ${r.attempts === 1 ? "try" : "tries"}).` };
    case "pending":
      return { label: "Sending", tone: "muted", detail: "Claimed by a run that has not finished." };
    default:
      return { label: "No report yet", tone: "muted", detail: "Resend accepted it. No delivery report has come back." };
  }
}

/** Count with its share of what was sent, e.g. "12 (6%)". */
export function share(part: number | undefined, total: number): string {
  const n = part ?? 0;
  return n > 0 && total > 0 ? `${n} (${pct(rate(n, total))})` : String(n);
}

/** Short lines about what one student did after the email, newest signal last. Empty when nothing is known. */
export function engagementLines(r: Pick<RecipientRow, "opens" | "clicks" | "visited_at" | "page_views">): string[] {
  const out: string[] = [];
  if ((r.opens ?? 0) > 0) out.push(r.opens === 1 ? "Opened" : `Opened ${r.opens} times`);
  if ((r.clicks ?? 0) > 0) out.push(r.clicks === 1 ? "Clicked a link" : `Clicked ${r.clicks} links`);
  if (r.visited_at) {
    const pages = r.page_views ?? 0;
    out.push(pages > 0 ? `Used the site (${pages} ${pages === 1 ? "page" : "pages"})` : "Used the site");
  }
  return out;
}

/** One row of email_recipient_activity: a link click or a site event. */
export interface ActivityRow {
  source: "click" | "site";
  at: string;
  what: string;
  detail: string | null;
  likely_bot: boolean;
}

const EVENT_WORDS: Record<string, string> = {
  page_view: "Viewed a page",
  login: "Signed in",
  opportunity_viewed: "Looked at a place",
  opportunity_search: "Searched",
  filter_changed: "Changed filters",
  opportunity_saved: "Saved a place",
  opportunity_unsaved: "Unsaved a place",
  tracker_status_changed: "Updated the tracker",
  outbound_apply_click: "Went to apply",
  apply_link_clicked: "Went to apply",
  apply_started: "Started an application",
  apply_submitted: "Sent an application",
  hours_logged: "Logged hours",
  hours_edited: "Edited hours",
  profile_completed: "Finished their profile",
  email_verified: "Confirmed their email",
  tool_used: "Used a tool",
};

/** Plain words and a short path for one activity row. Noise events (errors, speed metrics) return null. */
export function describeActivity(a: ActivityRow): { label: string; where: string; bot: boolean } | null {
  if (a.source === "site" && ["client_error", "web_vitals", "identify"].includes(a.what)) return null;
  const label = a.source === "click" ? "Clicked a link" : EVENT_WORDS[a.what] ?? a.what.replace(/_/g, " ");
  let where = "";
  if (a.detail) {
    try {
      const u = new URL(a.detail);
      const host = u.hostname.replace(/^www\./, "");
      const path = u.pathname === "/" ? "home page" : u.pathname;
      where = /(^|\.)clinicalhours\.org$/.test(host) ? path : `${host}${u.pathname === "/" ? "" : u.pathname}`;
    } catch {
      where = a.detail.slice(0, 80);
    }
  }
  return { label, where, bot: a.likely_bot };
}
