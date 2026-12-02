import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";

export type EmailPrefKey = "announcements" | "reminders" | "weekly_digest" | "openings";

export interface EmailPrefs {
  announcements: boolean;
  reminders: boolean;
  weekly_digest: boolean;
  openings: boolean;
  unsubscribed_all: boolean;
}

/** What someone with no saved row gets. Mirrors public.email_eligible() in the email migration. */
export const DEFAULT_EMAIL_PREFS: EmailPrefs = {
  announcements: true,
  reminders: true,
  weekly_digest: false,
  openings: false,
  unsubscribed_all: false,
};

/** One line each, shown in Settings. */
export const EMAIL_PREF_ROWS: Array<{ key: EmailPrefKey; label: string; help: string }> = [
  { key: "reminders", label: "Follow-up and deadline reminders", help: "An email on the day a follow-up or deadline you set in your tracker comes up." },
  { key: "weekly_digest", label: "Weekly summary", help: "Monday: hours logged against your goal, places to follow up on, and openings near you." },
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

  const query = useQuery({
    queryKey: emailPrefsKey(userId),
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<EmailPrefs> => {
      const { data, error } = await table()
        .select("announcements, reminders, weekly_digest, openings, unsubscribed_all")
        .eq("user_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return { ...DEFAULT_EMAIL_PREFS, ...(data ?? {}) };
    },
  });

  const prefs = query.data ?? DEFAULT_EMAIL_PREFS;

  /** Saves one toggle. Turning anything on also clears "unsubscribed from everything". */
  const setPref = useCallback(
    async (key: EmailPrefKey, value: boolean): Promise<boolean> => {
      if (!userId) return false;
      const prev = qc.getQueryData<EmailPrefs>(emailPrefsKey(userId)) ?? DEFAULT_EMAIL_PREFS;
      const next: EmailPrefs = { ...prev, [key]: value, unsubscribed_all: value ? false : prev.unsubscribed_all };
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
    [qc, userId],
  );

  return { prefs, isLoading: enabled && query.isLoading, isError: query.isError, enabled, setPref };
}
