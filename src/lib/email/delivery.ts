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
