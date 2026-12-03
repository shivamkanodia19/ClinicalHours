import { useState } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/layout/Callout";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { sendVerificationEmail } from "@/lib/email/sendVerification";
import { trackFeature } from "@/lib/tracking";
import { CityPrompt } from "./NearbyOpenings";
import { PAUSED_BANNER, allPrefsAre, bulkEmailPrefs, isPrefOn, keyNeedsCity } from "./emailPrefsState";
import { EMAIL_PREF_ROWS, useEmailPreferences, type EmailPrefKey } from "./useEmailPreferences";
import { useStudentProfile } from "./useStudentProfile";

const CITY_KEYS: EmailPrefKey[] = ["openings", "weekly_digest"];

/** Settings > Emails: one switch per kind of email. Changes save right away. */
export function EmailPreferences({ email, userId, fullName }: { email: string; userId: string; fullName: string }) {
  const { prefs, isLoading, enabled, setPref, setAll } = useEmailPreferences();
  const { needsVerification } = useEmailVerified();
  const { configured } = useEmailConfigured();
  const { profile, update: updateProfile } = useStudentProfile();
  const [sending, setSending] = useState(false);
  // Which row's city picker is open, and whether it is finishing a switch ("on") or just changing the city.
  const [picker, setPicker] = useState<{ key: EmailPrefKey; thenTurnOn: boolean } | null>(null);

  const city = (profile?.city ?? "").trim();

  const onToggle = async (key: EmailPrefKey, checked: boolean) => {
    if (checked && keyNeedsCity(key, city)) {
      setPicker({ key, thenTurnOn: true });
      return;
    }
    if (!checked && picker?.key === key) setPicker(null);
    if (await setPref(key, checked)) {
      trackFeature("profile", "field_saved", { field: `email_pref_${key}` });
      toast.success(checked ? "Turned on." : "Turned off.");
    }
  };

  const bulk = async (value: boolean) => {
    setPicker(null);
    if (await setAll((prev) => bulkEmailPrefs(prev, value, city))) {
      trackFeature("profile", "field_saved", { field: value ? "email_pref_all_on" : "email_pref_all_off" });
      toast.success(value ? (city ? "All turned on." : "Turned on. Add a city to get the ones about places near you.") : "All turned off.");
    }
  };

  const saveCity = async (c: string, s: string): Promise<boolean> => {
    const ok = await updateProfile({ city: c, state: s });
    if (!ok) return false;
    trackFeature("profile", "field_saved", { field: "location" });
    const open = picker;
    setPicker(null);
    if (open?.thenTurnOn && (await setPref(open.key, true))) {
      trackFeature("profile", "field_saved", { field: `email_pref_${open.key}` });
      toast.success("Turned on.");
    }
    return true;
  };

  const sendConfirmation = async () => {
    setSending(true);
    const outcome = await sendVerificationEmail({ userId, email, fullName: fullName || "there" });
    if (outcome === "sent") toast.success("Sent. Check your inbox in a minute or two.");
    else if (outcome === "already") toast.success("Your email is already confirmed.");
    else toast.error("Couldn't send the confirmation email. Try again in a moment.");
    setSending(false);
  };

  return (
    <div className="space-y-4">
      {!configured && (
        <Callout variant="info">{PAUSED_BANNER}</Callout>
      )}
      <p className="text-meta text-muted-foreground">Emails go to {email}.</p>
      {needsVerification && (
        <Callout variant="info" title="Confirm your email to get these">
          <p>We only send these once we know {email} is yours.</p>
          {configured && (
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => void sendConfirmation()} disabled={sending}>
              {sending ? "Sending..." : "Send confirmation email"}
            </Button>
          )}
        </Callout>
      )}
      {prefs.unsubscribed_all && (
        <p className="text-meta text-muted-foreground">You unsubscribed from everything. Turn any switch on to hear from us again.</p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!enabled || isLoading || allPrefsAre(prefs, false)} onClick={() => void bulk(false)}>
          Turn all off
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!enabled || isLoading || allPrefsAre(prefs, true)} onClick={() => void bulk(true)}>
          Turn all on
        </Button>
      </div>
      <div className="divide-y divide-border border-y border-border">
        {EMAIL_PREF_ROWS.map((row) => {
          const usesCity = CITY_KEYS.includes(row.key);
          return (
            <div key={row.key} className="py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <Label htmlFor={`email-pref-${row.key}`} className="text-ui font-medium">
                    {row.label}
                  </Label>
                  <p className="text-meta text-muted-foreground">{row.help}</p>
                </div>
                <Switch
                  id={`email-pref-${row.key}`}
                  checked={isPrefOn(prefs, row.key)}
                  disabled={!enabled || isLoading}
                  onCheckedChange={(checked) => void onToggle(row.key, checked)}
                />
              </div>
              {usesCity && city && picker?.key !== row.key && (
                <p className="mt-2 text-meta text-muted-foreground">
                  {city} ·{" "}
                  <button type="button" className="link" onClick={() => setPicker({ key: row.key, thenTurnOn: false })}>
                    Change
                  </button>
                </p>
              )}
              {usesCity && picker?.key === row.key && (
                <div className="mt-3 max-w-sm space-y-1.5">
                  <p className="text-meta text-muted-foreground">Which city? We need it to find places near you.</p>
                  <CityPrompt onSave={saveCity} defaultValue={picker?.thenTurnOn ? "" : [city, (profile?.state ?? "").trim()].filter(Boolean).join(", ")} />
                  <button type="button" className="link text-meta" onClick={() => setPicker(null)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-meta text-muted-foreground">
        We always send account emails: verification links, password resets and updates on applications you sent.
      </p>
    </div>
  );
}
