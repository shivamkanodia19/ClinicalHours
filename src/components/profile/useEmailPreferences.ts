import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";
import { DEFAULT_EMAIL_PREFS, nextEmailPrefs, type EmailPrefKey, type EmailPrefs } from "./emailPrefsState";

export { DEFAULT_EMAIL_PREFS, nextEmailPrefs, isPrefOn } from "./emailPrefsState";
export type { EmailPrefKey, EmailPrefs } from "./emailPrefsState";

/** One line each, shown in Settings. */
export const EMAIL_PREF_ROWS: Array<{ key: EmailPrefKey; label: string; help: string }> = [
  { key: "saved_alerts", label: "When a place you saved opens applications", help: "One email when a place you saved starts taking applications. You can turn it off for a single place with the bell beside its status in your tracker." },
  { key: "reminders", label: "Follow-up and deadline reminders", help: "An email on the day a follow-up or deadline you set in your tracker comes up." },
  { key: "weekly_digest", label: "Weekly summary", help: "Monday: hours logged against your goal, places to follow up on, and openings near you. We skip weeks with nothing to report." },
  { key: "openings", label: "New places near you", help: "When a hospital or clinic near your city starts accepting volunteers." },
  { key: "announcements", label: "Product news", help: "Rare notes about big changes to ClinicalHours, like new features or downtime." },
];

// email_preferences is newer than the generated Supabase types, so talk to it through a narrow cast.
interface Table {
  select: (cols: string) => { eq: (c: string, v: string) => { maybeSingle: () => PromiseLike<{ data: Partial<EmailPrefs> | null; error: unknown }> } };
  upsert: (row: Record<string, unknown>, opts: { onConflict: string }) => PromiseLike<{ error: unknown }>;
}
const table = () => (supabase as unknown as { from: (t: string) => Table }).from("email_preferences");

export const emailPrefsKey = (userId: string | undefined) => ["email-preferences", userId] as const;

export function useEmailPreferences() {
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const enabled = !!userId && !isGuest;

  const load = useCallback(async (): Promise<EmailPrefs> => {
    const { data, error } = await table()
      .select("announcements, reminders, weekly_digest, openings, saved_alerts, unsubscribed_all")
      .eq("user_id", userId!)
      .maybeSingle();
    if (error) throw error;
    return { ...DEFAULT_EMAIL_PREFS, ...(data ?? {}) };
  }, [userId]);

  const query = useQuery({ queryKey: emailPrefsKey(userId), enabled, staleTime: 60_000, queryFn: load });

  const prefs = query.data ?? DEFAULT_EMAIL_PREFS;

  /** Saves one toggle, built from the values shown. Turning one on ends "unsubscribed from everything" without reviving hidden ones. */
  const setPref = useCallback(
    async (key: EmailPrefKey, value: boolean): Promise<boolean> => {
      if (!userId) return false;
      // Never build the next row from defaults when the stored row has not loaded yet.
      let prev = qc.getQueryData<EmailPrefs>(emailPrefsKey(userId));
      if (!prev) {
        try {
          prev = await qc.fetchQuery({ queryKey: emailPrefsKey(userId), queryFn: load });
        } catch {
          toast.error("Couldn't save that. Try again.");
          return false;
        }
      }
      const next = nextEmailPrefs(prev, key, value);
      qc.setQueryData(emailPrefsKey(userId), next);
      const { error } = await table().upsert({ user_id: userId, ...next }, { onConflict: "user_id" });
      if (error) {
        qc.setQueryData(emailPrefsKey(userId), prev);
        logger.error("email preference save failed", error);
        toast.error("Couldn't save that. Try again.");
        return false;
      }
      // The older "email me about new places" flag on profiles follows the openings toggle.
      if (key === "openings") {
        await supabase.from("profiles").update({ email_opt_in: value }).eq("id", userId);
        qc.invalidateQueries({ queryKey: ["student-profile", userId] });
      }
      return true;
    },
    [qc, userId, load],
  );

  /** Saves a whole row at once ("Turn all on/off"). */
  const setAll = useCallback(
    async (build: (prev: EmailPrefs) => EmailPrefs): Promise<boolean> => {
      if (!userId) return false;
      let prev = qc.getQueryData<EmailPrefs>(emailPrefsKey(userId));
      if (!prev) {
        try {
          prev = await qc.fetchQuery({ queryKey: emailPrefsKey(userId), queryFn: load });
        } catch {
          toast.error("Couldn't save that. Try again.");
          return false;
        }
      }
      const next = build(prev);
      qc.setQueryData(emailPrefsKey(userId), next);
      const { error } = await table().upsert({ user_id: userId, ...next }, { onConflict: "user_id" });
      if (error) {
        qc.setQueryData(emailPrefsKey(userId), prev);
        logger.error("email preference save failed", error);
        toast.error("Couldn't save that. Try again.");
        return false;
      }
      if (next.openings !== prev.openings) {
        await supabase.from("profiles").update({ email_opt_in: next.openings }).eq("id", userId);
        qc.invalidateQueries({ queryKey: ["student-profile", userId] });
      }
      return true;
    },
    [qc, userId, load],
  );

  return { prefs, isLoading: enabled && query.isLoading, isError: query.isError, enabled, setPref, setAll };
}
