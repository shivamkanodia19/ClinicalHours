import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import type { User } from "@supabase/supabase-js";

/** Google (and other OAuth) sign-ins come with an email the provider already verified. */
export function verifiedByProvider(user: Pick<User, "app_metadata" | "identities"> | null | undefined): boolean {
  if (!user) return false;
  const providers = new Set<string>([
    ...((user.app_metadata?.providers as string[] | undefined) ?? []),
    ...(user.app_metadata?.provider ? [String(user.app_metadata.provider)] : []),
    ...((user.identities ?? []).map((i) => i.provider)),
  ]);
  return providers.has("google");
}

export function useEmailVerified() {
  const { user } = useAuth();
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchEmailVerified = useCallback(async () => {
    if (!user) {
      setEmailVerified(null);
      setLoading(false);
      return;
    }
    // Provider-verified or confirmed by Supabase Auth: never ask for a confirmation again.
    if (verifiedByProvider(user) || user.email_confirmed_at) {
      setEmailVerified(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data } = await supabase
        .from("profiles")
        .select("email_verified")
        .eq("id", user.id)
        .single();

      setEmailVerified(data?.email_verified ?? false);
    } catch {
      setEmailVerified(false);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchEmailVerified();
  }, [fetchEmailVerified]);

  const needsVerification = !!user && emailVerified === false;
  const isVerified = !!user && emailVerified === true;

  return {
    emailVerified: emailVerified ?? false,
    needsVerification,
    isVerified,
    loading,
    refetch: fetchEmailVerified,
  };
}
