import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { logger } from "@/lib/logger";
import {
  trackOpportunitySaved,
  trackOpportunityUnsaved,
  type OpportunityViewSource,
} from "@/lib/tracking";

/**
 * The signed-in student's saved opportunity ids, with optimistic save / unsave.
 * Anonymous visitors get an empty set and `loading=false` immediately.
 * Callers must gate `toggle` behind useAccountGate().ensure first.
 */
export function useSavedOpportunities(source: OpportunityViewSource) {
  const { user, isReady } = useAuth();
  const { toast } = useToast();
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    if (!isReady) return;
    if (!user) {
      setSavedIds(new Set());
      setLoading(false);
      return;
    }
    setLoading(true);
    supabase
      .from("saved_opportunities")
      .select("opportunity_id")
      .eq("user_id", user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) logger.error("Error fetching saved opportunities", error);
        setSavedIds(new Set((data ?? []).map((r) => r.opportunity_id)));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isReady]);

  const setPending = (id: string, on: boolean) => {
    if (on) pendingRef.current.add(id);
    else pendingRef.current.delete(id);
    setPendingIds(new Set(pendingRef.current));
  };

  const flip = (id: string, saved: boolean) =>
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (saved) next.add(id);
      else next.delete(id);
      return next;
    });

  const save = useCallback(
    async (id: string) => {
      if (!user || pendingRef.current.has(id)) return;
      flip(id, true);
      setPending(id, true);
      let { error } = await supabase.from("saved_opportunities").insert({ user_id: user.id, opportunity_id: id });
      // One silent retry on transient failures (PostgREST cold start).
      if (error && error.code !== "23505") {
        await new Promise((r) => setTimeout(r, 600));
        ({ error } = await supabase.from("saved_opportunities").insert({ user_id: user.id, opportunity_id: id }));
      }
      setPending(id, false);
      if (error && error.code !== "23505") {
        flip(id, false);
        toast({ title: "Couldn't save", description: "Please try again.", variant: "destructive" });
        return;
      }
      if (!error) {
        trackOpportunitySaved(id, { source });
        toast({ title: "Saved to your tracker", description: "Find it on your dashboard." });
      }
    },
    [user, source, toast],
  );

  const unsave = useCallback(
    async (id: string) => {
      if (!user || pendingRef.current.has(id)) return;
      flip(id, false);
      setPending(id, true);
      const { error } = await supabase
        .from("saved_opportunities")
        .delete()
        .eq("user_id", user.id)
        .eq("opportunity_id", id);
      setPending(id, false);
      if (error) {
        flip(id, true);
        toast({ title: "Couldn't remove", description: "Please try again.", variant: "destructive" });
        return;
      }
      trackOpportunityUnsaved(id, { source });
    },
    [user, source, toast],
  );

  const toggle = useCallback(
    (id: string) => (savedIds.has(id) ? unsave(id) : save(id)),
    [savedIds, save, unsave],
  );

  return { savedIds, loading, pendingIds, save, unsave, toggle };
}
