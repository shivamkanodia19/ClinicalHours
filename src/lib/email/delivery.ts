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
