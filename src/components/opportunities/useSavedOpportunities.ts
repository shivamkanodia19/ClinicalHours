import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { logger } from "@/lib/logger";
import { displayName } from "@/components/opportunities/opportunityUtils";
import { saveToastForOpportunity } from "@/lib/savedAlerts";
import { insertableRow, isBareSavedRow, offerUndo, undoWindowMs } from "@/lib/undoRemove";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import {
  trackOpportunitySaved,
  trackOpportunityUnsaved,
  type OpportunityViewSource,
} from "@/lib/tracking";

/**
 * Combine a server snapshot with local writes made after that snapshot was requested.
 * A SELECT that started before an INSERT/DELETE committed can return after the optimistic flip;
 * without this it would overwrite the flip and the button would silently revert.
 */
export function mergeSavedSnapshot(
  serverIds: Iterable<string>,
  localWrites: Map<string, { t: number; saved: boolean }>,
  requestedAt: number,
): Set<string> {
  const next = new Set(serverIds);
  for (const [id, w] of localWrites) {
    if (w.t <= requestedAt) continue;
    if (w.saved) next.add(id);
    else next.delete(id);
  }
  return next;
}

/**
 * The signed-in student's saved opportunity ids, with optimistic save / unsave.
 * Anonymous visitors get an empty set and `loading=false` immediately.
 * Callers must gate `toggle` behind useAccountGate().ensure first.
 */
export function useSavedOpportunities(source: OpportunityViewSource, opts: { alwaysUndo?: boolean } = {}) {
  const { user, isReady } = useAuth();
  const { configured: emailConfigured } = useEmailConfigured();
  const { toast } = useToast();
  const qc = useQueryClient();
  // Key on the id, not the user object: token refreshes hand back a new object and would refetch mid-click.
  const userId = user?.id ?? null;
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const savedRef = useRef(savedIds);
  savedRef.current = savedIds;
  const clock = useRef(0);
  const localWrites = useRef(new Map<string, { t: number; saved: boolean }>());

  useEffect(() => {
    let cancelled = false;
    if (!isReady) return;
    if (!userId) {
      setSavedIds(new Set());
      setLoadError(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    const requestedAt = ++clock.current;
    supabase
      .from("saved_opportunities")
      .select("opportunity_id")
      .eq("user_id", userId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) logger.error("Error fetching saved opportunities", error);
        setLoadError(!!error);
        setSavedIds(mergeSavedSnapshot((data ?? []).map((r) => r.opportunity_id), localWrites.current, requestedAt));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, isReady, reloadTick]);

  // A failed read leaves every heart on "Save"; try again when the student comes back to the tab.
  useEffect(() => {
    if (!loadError) return;
    const retry = () => {
      if (document.visibilityState === "visible") setReloadTick((n) => n + 1);
    };
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [loadError]);

  const setPending = (id: string, on: boolean) => {
    if (on) pendingRef.current.add(id);
    else pendingRef.current.delete(id);
    setPendingIds(new Set(pendingRef.current));
  };

  const flip = (id: string, saved: boolean) => {
    localWrites.current.set(id, { t: ++clock.current, saved });
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (saved) next.add(id);
      else next.delete(id);
      return next;
    });
  };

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
        // "We'll tell you when it opens" only for a place that is not open right now (every new save has the bell on).
        void saveToastForOpportunity(id, emailConfigured).then((t) => toast(t));
      }
      // The tracker, dashboard cards and setup checklist read saved places from this cache.
      void qc.invalidateQueries({ queryKey: ["tracker"] });
    },
    [user, source, toast, qc, emailConfigured],
  );

  const unsave = useCallback(
    async (id: string) => {
      if (!user || pendingRef.current.has(id)) return;
      flip(id, false);
      setPending(id, true);
      // RETURNING gives back the whole row (status, notes, dates, contact) so Undo can put it back.
      const { data: removed, error } = await supabase
        .from("saved_opportunities")
        .delete()
        .eq("user_id", user.id)
        .eq("opportunity_id", id)
        .select("*, opportunities (name)");
      setPending(id, false);
      if (error) {
        flip(id, true);
        toast({ title: "Couldn't remove", description: "Please try again.", variant: "destructive" });
        return;
      }
      trackOpportunityUnsaved(id, { source });
      void qc.invalidateQueries({ queryKey: ["tracker"] });
      const row = (removed?.[0] ?? null) as Record<string, unknown> | null;
      if (row && undoWindowMs(isBareSavedRow(row), !!opts.alwaysUndo) !== null) {
        // The student has work on this row (or this is the listing page, where Undo is always on offer): a way back, not a silent loss.
        const joined = row.opportunities as { name?: string } | { name?: string }[] | null;
        const rawName = Array.isArray(joined) ? joined[0]?.name : joined?.name;
        offerUndo(`Removed ${rawName ? displayName(rawName) : "this place"}.`, async () => {
          const { error: reinsertError } = await supabase.from("saved_opportunities").insert(insertableRow(row) as never);
          if (reinsertError) return false;
          flip(id, true);
          void qc.invalidateQueries({ queryKey: ["tracker"] });
          return true;
        }, { duration: undoWindowMs(isBareSavedRow(row), !!opts.alwaysUndo) ?? undefined });
        return;
      }
      toast({ title: "Removed from your tracker" });
    },
    [user, source, toast, qc, opts.alwaysUndo],
  );

  // Reads the latest set from a ref so a stale render can't flip the wrong way; save/unsave ignore ids already in flight.
  const toggle = useCallback(
    (id: string) => (savedRef.current.has(id) ? unsave(id) : save(id)),
    [save, unsave],
  );

  return { savedIds, loading, loadError, pendingIds, save, unsave, toggle };
}
