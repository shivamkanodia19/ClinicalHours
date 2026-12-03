import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Whether the site can send email right now. Read once per session from the email-status function
 * (one boolean, no sign-in needed). Anything unexpected counts as "not configured", so we never
 * promise an email we cannot send. Pass `enabled: false` to wait (for example until a dialog opens).
 */
export function useEmailConfigured(opts: { enabled?: boolean } = {}) {
  const enabled = opts.enabled ?? true;
  const { data, isLoading } = useQuery({
    queryKey: ["email-configured"],
    enabled,
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
    queryFn: async (): Promise<boolean> => {
      try {
        const { data, error } = await supabase.functions.invoke("email-status", { body: { scope: "configured" } });
        if (error) return false;
        const d = data as { configured?: unknown; status?: { configured?: unknown } } | null;
        return d?.configured === true || d?.status?.configured === true;
      } catch {
        return false;
      }
    },
  });
  return { configured: data === true, isLoading: enabled && isLoading };
}
