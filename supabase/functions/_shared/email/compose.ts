import { oneClickUnsubscribeUrl, listUnsubscribeHeaders, preferencesUrl, unsubscribePageUrl } from "./links.ts";
import { buildEmail, type Template, transactionalFooter } from "./templates.ts";
import { TRANSACTIONAL_KINDS } from "./types.ts";
import type { EmailConfig, EmailKind, OutgoingEmail, RenderedEmail } from "./types.ts";

/** Placeholder shown in previews when EMAIL_POSTAL_ADDRESS is not set yet. */
export const POSTAL_PLACEHOLDER = "[your mailing address goes here]";
/** Sample token for previews (never a real token). */
export const PREVIEW_TOKEN = "00000000-0000-4000-8000-000000000000";

export interface ComposeInput {
  kind: EmailKind;
  to: string;
  template: Template;
  /** Unsubscribe token for this recipient. Required for non-transactional mail. */
  token?: string;
  idempotencyKey?: string;
  /** Previews render with a placeholder address when none is configured. */
  preview?: boolean;
}

export interface Composed {
  rendered: RenderedEmail;
  message: OutgoingEmail;
  /** Why this cannot be sent for real (empty when fine). */
  problems: string[];
}

/**
 * Renders one recipient's email: layout, footer (unsubscribe, preferences, postal address) and headers
 * (List-Unsubscribe + List-Unsubscribe-Post for anything that is not transactional).
 */
export function composeEmail(cfg: EmailConfig, i: ComposeInput): Composed {
  const transactional = TRANSACTIONAL_KINDS.includes(i.kind);
  const problems: string[] = [];
  let headers: Record<string, string> | undefined;

  const footer = transactional
    ? transactionalFooter()
    : (() => {
        const token = i.token ?? (i.preview ? PREVIEW_TOKEN : "");
        const oneClick = oneClickUnsubscribeUrl(cfg, token);
        if (oneClick) headers = listUnsubscribeHeaders(oneClick);
        else problems.push("No valid unsubscribe token or SUPABASE_URL for the one-click header");
        if (!cfg.postalAddress && !i.preview) problems.push("EMAIL_POSTAL_ADDRESS is not set (required for marketing/announcement mail)");
        return {
          reason: FOOTER_REASON[i.kind],
          unsubscribeUrl: token ? unsubscribePageUrl(cfg, token) : undefined,
          preferencesUrl: preferencesUrl(cfg),
          postalAddress: cfg.postalAddress ?? (i.preview ? POSTAL_PLACEHOLDER : undefined),
        };
      })();

  const rendered = buildEmail(i.template, footer);
  return {
    rendered,
    problems,
    message: { to: i.to, subject: rendered.subject, html: rendered.html, text: rendered.text, headers, idempotencyKey: i.idempotencyKey },
  };
}

const FOOTER_REASON: Record<EmailKind, string> = {
  announcement: "You are getting this one-time note because you have a ClinicalHours account.",
  reminder: "You are getting this because you set a follow-up date or deadline in your tracker.",
  digest: "You are getting this weekly summary because you turned it on in your email settings.",
  openings: "You are getting this because you asked for alerts about places near you.",
  saved_alert: "You are getting this because you saved a place and asked to hear when it opens. You can turn this off for one place or for everyone.",
  verification: "",
};
