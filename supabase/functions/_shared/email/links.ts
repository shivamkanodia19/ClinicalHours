import type { EmailConfig } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(s: string): boolean {
  return UUID.test(s);
}

/** RFC 8058 target: an HTTPS endpoint that accepts a cookie-less POST. Must not redirect. */
export function oneClickUnsubscribeUrl(cfg: EmailConfig, token: string): string | null {
  if (!cfg.supabaseUrl || !isUuid(token)) return null;
  return `${cfg.supabaseUrl}/functions/v1/email-unsubscribe?token=${encodeURIComponent(token)}`;
}

/** The page people see when they click the footer link (needs one more click, so link scanners cannot unsubscribe anyone). */
export function unsubscribePageUrl(cfg: EmailConfig, token: string): string {
  return `${cfg.siteUrl}/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function preferencesUrl(cfg: EmailConfig): string {
  return `${cfg.siteUrl}/settings?tab=notifications`;
}

/** Headers for subscription mail. Gmail and Yahoo require both for bulk senders. */
export function listUnsubscribeHeaders(oneClickUrl: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${oneClickUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
