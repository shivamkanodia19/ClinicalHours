import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { reachHint } from "@/lib/email/clientLogic";
import { sendVerificationEmail } from "@/lib/email/sendVerification";
import { cn } from "@/lib/utils";
import { useEmailPreferences, type EmailPrefKey } from "./useEmailPreferences";

const FIX = "link font-medium disabled:opacity-60";

/**
 * One line that shows only when an email of this kind would not reach the person, with a one-tap fix.
 * Renders nothing when it would be delivered, and nothing while email sending is off.
 */
export function EmailReachHint({
  kind = "reminders",
  className,
  verifyOnly = false,
}: {
  kind?: EmailPrefKey;
  className?: string;
  /** Skip the "turned off" case (the caller handles that) and only offer the confirmation link. */
  verifyOnly?: boolean;
}) {
  const { user, isGuest } = useAuth();
  const { configured } = useEmailConfigured();
  const { prefs, isLoading, enabled, setPref } = useEmailPreferences();
  const { needsVerification, loading: verifying } = useEmailVerified();
  const [busy, setBusy] = useState(false);

  if (!user || isGuest || !enabled || isLoading || verifying) return null;
  const shown = verifyOnly ? { ...prefs, [kind]: true, unsubscribed_all: false } : prefs;
  const hint = reachHint({ configured, needsVerification, prefs: shown, kind });
  if (!hint) return null;

  const turnOn = async () => {
    setBusy(true);
    if (await setPref(kind, true)) toast.success("Turned on.");
    setBusy(false);
  };

  const sendLink = async () => {
    if (!user.email) return;
    setBusy(true);
    const name = (user.user_metadata?.full_name as string | undefined) || "there";
    const outcome = await sendVerificationEmail({ userId: user.id, email: user.email, fullName: name });
    if (outcome === "sent") toast.success("Sent. Check your inbox in a minute or two.");
    else if (outcome === "already") toast.success("Your email is already confirmed.");
    else toast.error("Couldn't send the link. Try again in a moment.");
    setBusy(false);
  };

  return (
    <p className={cn("text-meta text-muted-foreground", className)} role="status">
      {hint === "off" ? (
        <>
          {kind === "saved_alerts" ? "Email alerts are off." : "Email reminders are off."}{" "}
          <button type="button" className={FIX} onClick={() => void turnOn()} disabled={busy}>
            Turn on
          </button>
        </>
      ) : (
        <>
          Confirm your email so this can reach you.{" "}
          <button type="button" className={FIX} onClick={() => void sendLink()} disabled={busy}>
            Send link
          </button>
        </>
      )}
    </p>
  );
}
