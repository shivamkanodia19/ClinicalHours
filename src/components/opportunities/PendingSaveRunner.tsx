import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { pendingSaveMessage, takePendingSave } from "@/lib/pendingSave";
import { trackOpportunitySaved } from "@/lib/tracking";
import { displayName } from "@/components/opportunities/opportunityUtils";

/** Renders nothing. Once a student is signed in, performs the save they tapped before signing in (once). */
export function PendingSaveRunner() {
  const { user, isGuest, isReady } = useAuth();
  const qc = useQueryClient();
  const running = useRef(false);
  const userId = user && !isGuest ? user.id : null;

  useEffect(() => {
    if (!isReady || !userId || running.current) return;
    const pending = takePendingSave();
    if (!pending) return;
    running.current = true;
    void (async () => {
      try {
        const { error } = await supabase.from("saved_opportunities").insert({ user_id: userId, opportunity_id: pending.opportunityId });
        // 23505: already saved, which is the outcome they wanted.
        if (error && error.code !== "23505") {
          toast.error("Couldn't save that place. Tap Save again.");
          return;
        }
        if (!error) trackOpportunitySaved(pending.opportunityId, { source: "detail" });
        const { data } = await supabase.from("opportunities").select("name").eq("id", pending.opportunityId).maybeSingle();
        toast.success(pendingSaveMessage(data?.name ? displayName(data.name) : null), { duration: 8000 });
        void qc.invalidateQueries({ queryKey: ["tracker"] });
      } finally {
        running.current = false;
      }
    })();
  }, [isReady, userId, qc]);

  return null;
}
