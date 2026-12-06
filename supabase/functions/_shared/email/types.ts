/** Shared email types. Pure TypeScript: no Deno or DOM globals, so vitest can import these files too. */

export type EmailKind = "announcement" | "reminder" | "digest" | "openings" | "saved_alert" | "verification" | "password_reset";

/** Kinds that are service/account mail rather than a subscription: no unsubscribe header or link. */
export const TRANSACTIONAL_KINDS: readonly EmailKind[] = ["verification", "password_reset"];

/** Kinds a student can switch on or off (everything that is not account mail). */
export type SubscriptionKind = Exclude<EmailKind, "verification" | "password_reset">;

/** One email's content. The HTML and plain-text bodies are both rendered from this, so they never drift apart. */
export interface EmailContent {
  /** Hidden inbox preview line (about 40 to 90 characters). */
  preheader: string;
  heading: string;
  /** Plain strings. They are HTML-escaped when rendered; never put markup in them. */
  paragraphs: string[];
  /** Paragraphs use the light formatting in format.ts (**bold**, *italic*, [links](https://...), "- " lists). Admin announcements only. */
  formatted?: boolean;
  bullets?: string[];
  /** The single call to action. url must be http(s). */
  button?: { label: string; url: string };
  /** Smaller paragraphs after the button. */
  closing?: string[];
  /** One quiet text link after everything else (for example "Stop alerts for this place"). url must be http(s). */
  quietLink?: { label: string; url: string };
}

export interface EmailFooter {
  /** One sentence: why this person is getting this email. */
  reason: string;
  /** Visible unsubscribe page (omit for transactional mail). */
  unsubscribeUrl?: string;
  /** Link to the Settings > Emails page. */
  preferencesUrl?: string;
  /** Physical mailing address (CAN-SPAM). Required for non-transactional mail. */
  postalAddress?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  /** Sent as the Idempotency-Key header (Resend keeps keys for 24 hours). */
  idempotencyKey?: string;
}

/** One shape (not a union) so it narrows the same way under strict and non-strict tsconfigs. */
export interface SendResult {
  ok: boolean;
  /** Provider message id when ok. */
  id?: string | null;
  error?: string;
  /** Worth trying again later (rate limit, quota, 5xx, network). */
  retryable?: boolean;
  notConfigured?: boolean;
}

export interface EmailConfig {
  apiKey: string | null;
  /** e.g. "ClinicalHours <hello@updates.clinicalhours.org>" */
  from: string | null;
  replyTo: string | null;
  postalAddress: string | null;
  siteUrl: string;
  supabaseUrl: string | null;
  /** apiKey and from are both set. */
  configured: boolean;
}
