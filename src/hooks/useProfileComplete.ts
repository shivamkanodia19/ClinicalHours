import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/logger";
import { GATE_FIELD_KEYS, gateMissing, profileFields } from "@/components/profile/profileLogic";

interface ProfileCompletenessResult {
  isComplete: boolean;
  isLoading: boolean;
  missingFields: string[];
  profile: {
    full_name: string;
    university: string | null;
    major: string | null;
    graduation_year: number | null;
    clinical_hours: number | null;
  } | null;
}

// Fields required to participate in reviews and Q&A: the same list and rules as the Settings meter (profileLogic).
const REQUIRED_FIELDS = GATE_FIELD_KEYS.map((key) => ({ key, label: gateLabel(key) }));

function gateLabel(key: string): string {
  return profileFields({}).find((f) => f.key === key)?.label ?? key;
}

export function useProfileComplete(): ProfileCompletenessResult {
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileCompletenessResult["profile"]>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchProfile = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      setProfile(null);
      setMissingFields(REQUIRED_FIELDS.map(f => f.label));
      return;
    }

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, university, major, graduation_year, clinical_hours, pre_med_track")
        .eq("id", user.id)
        .single();

      if (error) throw error;

      setProfile(data);

      const missing = gateMissing(data ?? {}).map((f) => f.label);

      setMissingFields(missing);
    } catch (error) {
      logger.error("Error fetching profile for completeness check", error);
      setMissingFields(REQUIRED_FIELDS.map(f => f.label));
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile, refreshKey]);

  // Refresh profile when window regains focus (user returns from profile page)
  useEffect(() => {
    const handleFocus = () => {
      if (user) {
        setRefreshKey(prev => prev + 1);
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user]);

  // Simple boolean: profile is complete if loaded, user exists, and no missing fields
  const isComplete = !isLoading && !!user && !!profile && missingFields.length === 0;

  return {
    isComplete,
    isLoading,
    missingFields,
    profile,
  };
}

export { REQUIRED_FIELDS };
