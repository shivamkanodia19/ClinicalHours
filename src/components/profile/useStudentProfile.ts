import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";
import { completenessPercent, isProfileComplete } from "@/components/profile/profileLogic";
import { trackProfileCompleted } from "@/lib/tracking";
import { writeApplyYear } from "@/components/dashboard/goals";
import type { TablesUpdate } from "@/integrations/supabase/types";

export interface StudentProfile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  university: string | null;
  major: string | null;
  graduation_year: number | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  linkedin_url: string | null;
  resume_url: string | null;
  gpa: number | null;
  clinical_hours: number | null;
  application_cycle: number | null;
  hours_goal: number | null;
  journey_stage: string | null;
  email_opt_in: boolean | null;
  pre_med_track: string | null;
  onboarding_complete: boolean | null;
  dashboard_tutorial_complete: boolean | null;
  heard_about?: string | null;
}

const COLUMNS =
  "id, full_name, avatar_url, university, major, graduation_year, city, state, phone, linkedin_url, resume_url, gpa, clinical_hours, application_cycle, hours_goal, journey_stage, email_opt_in, pre_med_track, onboarding_complete, dashboard_tutorial_complete, heard_about";

export type ProfilePatch = TablesUpdate<"profiles">;

export const profileQueryKey = (userId: string | undefined) => ["student-profile", userId] as const;

/**
 * Shared profile row (TanStack Query) with optimistic single-field updates.
 * Signed-out users and guests get `profile = null` and `canEdit = false`.
 */
export function useStudentProfile() {
  const { user, isGuest } = useAuth();
  const qc = useQueryClient();
  const userId = user?.id;
  const canEdit = !!userId && !isGuest;

  const query = useQuery({
    queryKey: profileQueryKey(userId),
    enabled: canEdit,
    staleTime: 60_000,
    queryFn: async (): Promise<StudentProfile | null> => {
      const { data, error } = await supabase.from("profiles").select(COLUMNS).eq("id", userId!).maybeSingle();
      if (error) throw error;
      if (data?.application_cycle) writeApplyYear(data.application_cycle, userId);
      return (data as StudentProfile | null) ?? null;
    },
  });

  /** Optimistic update. Resolves true on success; rolls back and toasts on failure. */
  const update = useCallback(
    async (patch: ProfilePatch): Promise<boolean> => {
      if (!userId) return false;
      const key = profileQueryKey(userId);
      const prev = qc.getQueryData<StudentProfile | null>(key);
      qc.setQueryData<StudentProfile | null>(key, (old) => (old ? ({ ...old, ...patch } as StudentProfile) : old));
      const { error } = await supabase.from("profiles").update(patch).eq("id", userId);
      if (error) {
        logger.error("Profile update failed", error);
        qc.setQueryData(key, prev);
        toast.error("Could not save that change. Try again in a moment.");
        return false;
      }
      // First time school, graduation year and state are all set (the edit that completed it, not every later save).
      const after = { ...prev, ...patch } as StudentProfile;
      if (prev && !isProfileComplete(prev) && isProfileComplete(after)) {
        trackProfileCompleted({
          fields_filled: ["university", "graduation_year", "state"],
          completeness: completenessPercent(after),
        });
      }
      if ("graduation_year" in patch) void qc.invalidateQueries({ queryKey: ["hours-benchmark", userId] });
      if ("application_cycle" in patch) writeApplyYear((patch.application_cycle as number | null) ?? null, userId);
      return true;
    },
    [qc, userId],
  );

  const refetch = query.refetch;
  return {
    profile: query.data ?? null,
    isLoading: canEdit && query.isLoading,
    /** The load failed, or finished without a profiles row. */
    isError: canEdit && !query.isLoading && (query.isError || query.data == null) && !query.isFetching,
    canEdit,
    userId,
    update,
    refetch,
  };
}
