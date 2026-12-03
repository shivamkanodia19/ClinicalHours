import type { EmailConfig } from "./types.ts";

export const DEFAULT_SITE_URL = "https://www.clinicalhours.org";

/** Strip control characters (blocks header injection through env values) and trim. */
function clean(v: string | undefined | null): string | null {
  // deno-lint-ignore no-control-regex
  const s = (v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim();
  return s ? s : null;
}

/**
 * Reads email settings from a getter (Deno.env.get in functions, an object in tests).
 *   RESEND_API_KEY        Resend API key (without it every send is a no-op)
 *   EMAIL_FROM            "ClinicalHours <hello@updates.clinicalhours.org>" (must be on a domain verified in Resend)
 *   EMAIL_REPLY_TO        where replies land, e.g. clinicalhours.org@gmail.com
 *   EMAIL_POSTAL_ADDRESS  mailing address printed in the footer of non-transactional mail
 *   EMAIL_SITE_URL        optional override of https://www.clinicalhours.org
 */
export function readEmailConfig(get: (name: string) => string | undefined): EmailConfig {
  const apiKey = clean(get("RESEND_API_KEY"));
  const from = clean(get("EMAIL_FROM"));
  const site = clean(get("EMAIL_SITE_URL")) ?? DEFAULT_SITE_URL;
  return {
    apiKey,
    from,
    replyTo: clean(get("EMAIL_REPLY_TO")),
    postalAddress: clean(get("EMAIL_POSTAL_ADDRESS")),
    siteUrl: site.replace(/\/+$/, ""),
    supabaseUrl: clean(get("SUPABASE_URL"))?.replace(/\/+$/, "") ?? null,
    configured: Boolean(apiKey && from),
  };
}

/** Safe to show anywhere: booleans only, never the values. */
export function emailStatus(cfg: EmailConfig) {
  return {
    configured: cfg.configured,
    api_key: Boolean(cfg.apiKey),
    from: Boolean(cfg.from),
    reply_to: Boolean(cfg.replyTo),
    postal_address: Boolean(cfg.postalAddress),
  };
}
