import { isPrefOn, type EmailPrefKey, type EmailPrefs } from "@/components/profile/emailPrefsState";

export type SendOutcome = "sent" | "paused" | "failed" | "already";

/** Reads the answer of the send-verification-email function. `configured:false` means sending is off for everyone. */
export function verificationOutcome(data: unknown, error: unknown): SendOutcome {
  const d = (data ?? {}) as { success?: boolean; configured?: boolean; alreadyVerified?: boolean };
  if (d.configured === false) return "paused";
  if (error) return "failed";
  if (d.alreadyVerified) return "already";
  return d.success === true ? "sent" : "failed";
}

/** Reads the answer of the send-password-reset function. The same for every address, so it reveals nothing about accounts. */
export function resetOutcome(data: unknown, error: unknown): "sent" | "paused" | "failed" {
  const d = (data ?? {}) as { success?: boolean; configured?: boolean };
  if (d.configured === false) return "paused";
  if (error) return "failed";
  return d.success === false ? "failed" : "sent";
}

export type ReachHint = "off" | "verify" | null;

/**
 * What stands between this person and an email of this kind. Nothing is shown while sending is off,
 * because a fix would not change anything yet.
 */
export function reachHint(opts: { configured: boolean; needsVerification: boolean; prefs: EmailPrefs; kind?: EmailPrefKey }): ReachHint {
  if (!opts.configured) return null;
  if (!isPrefOn(opts.prefs, opts.kind ?? "reminders")) return "off";
  if (opts.needsVerification) return "verify";
  return null;
}

/** Message for the sign-up toast, by what happened. */
export function signupEmailCopy(outcome: SendOutcome): string {
  if (outcome === "sent") return "Account created. We also emailed you a link to confirm your address.";
  if (outcome === "already") return "Account created.";
  return "Account created. We couldn't send the confirmation email yet. Your account works; you can resend it from Settings.";
}

export const RESET_PAUSED_COPY =
  "Password reset by email is down right now. If you signed up with Google, use Continue with Google. Otherwise write to us through the contact page.";

export const SIGN_IN_FAILED_COPY = "Incorrect email or password. If you signed up with Google, use Continue with Google.";
