import { useState } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/layout/Callout";
import { supabase } from "@/integrations/supabase/client";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { trackFeature } from "@/lib/tracking";
import { EMAIL_PREF_ROWS, useEmailPreferences, type EmailPrefKey } from "./useEmailPreferences";

/** Settings > Emails: one switch per kind of email. Changes save right away. */
export function EmailPreferences({ email, userId, fullName }: { email: string; userId: string; fullName: string }) {
  const { prefs, isLoading, enabled, setPref } = useEmailPreferences();
  const { needsVerification } = useEmailVerified();
  const [sending, setSending] = useState(false);

  const onToggle = async (key: EmailPrefKey, checked: boolean) => {
    if (await setPref(key, checked)) {
      trackFeature("profile", "field_saved", { field: `email_pref_${key}` });
      toast.success(checked ? "Turned on." : "Turned off.");
    }
  };

  const sendConfirmation = async () => {
    setSending(true);
    try {
      const { error } = await supabase.functions.invoke("send-verification-email", {
        body: { userId, email, fullName: fullName || "there", origin: window.location.origin },
      });
      if (error) throw error;
      toast.success("Sent. Check your inbox in a minute or two.");
    } catch {
      toast.error("Couldn't send the confirmation email. Try again in a moment.");
    } finally {
      setSending(false);
    }
  };

  const anyOn = EMAIL_PREF_ROWS.some((r) => prefs[r.key]);

  return (
    <div className="space-y-4">
      {needsVerification && anyOn && (
        <Callout variant="info" title="Confirm your email to get these">
          <p>We only send these once we know {email} is yours.</p>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => void sendConfirmation()} disabled={sending}>
            {sending ? "Sending..." : "Send confirmation email"}
          </Button>
        </Callout>
      )}
      {prefs.unsubscribed_all && (
        <p className="text-meta text-muted-foreground">You unsubscribed from everything. Turn any switch on to hear from us again.</p>
      )}
      <div className="divide-y divide-border border-y border-border">
        {EMAIL_PREF_ROWS.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4 py-4">
            <div className="space-y-1">
              <Label htmlFor={`email-pref-${row.key}`} className="text-ui font-medium">
                {row.label}
              </Label>
              <p className="text-meta text-muted-foreground">{row.help}</p>
            </div>
            <Switch
              id={`email-pref-${row.key}`}
              checked={prefs[row.key] && !prefs.unsubscribed_all}
              disabled={!enabled || isLoading}
              onCheckedChange={(checked) => void onToggle(row.key, checked)}
            />
          </div>
        ))}
      </div>
      <p className="text-meta text-muted-foreground">
        We always send account emails: verification links, password resets and updates on applications you sent.
      </p>
    </div>
  );
}
