import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchListingStatus, myCheckStateKey, requestStatusCheckResult, runLiveCheck, trackListing } from "@/lib/stickiness/data";
import { useAuth } from "@/hooks/useAuth";
import {
  CHECK_LATE_LINE,
  NO_SITE_LINE,
  POLL_AFTER_SLOW_MS,
  SIGNED_OUT_CHECK_MESSAGE,
  SIGNED_OUT_QUEUED_MESSAGE,
  SLOW_CHECK_MS,
  daysSince,
  shouldQueue,
  viewForCheck,
  type CheckResponse,
  type CheckView,
  type ListingApp,
} from "@/lib/stickiness/logic";
import { readCheckStamp, readRequestStamp, writeCheckStamp, writeRequestStamp, type CheckStamp } from "@/lib/stickiness/storage";

export type LiveCheckState =
  | { phase: "idle" }
  | { phase: "running" }
  /** No answer after SLOW_CHECK_MS: "Still working…". */
  | { phase: "slow" }
  | { phase: "done"; view: CheckView; queued: boolean };

const wait = (ms: number) => new Promise<"timer">((resolve) => setTimeout(() => resolve("timer"), ms));

/**
 * "Ask us to check": signed in, runs the check-listing function (reads their page, no AI) and, when the function says a person should
 * look later (paused, no page stored, caps, error), files the request through request_status_check.
 * Signed out, files the request directly and calls `onRequireAuth` so the page can open its sign-in prompt (live checks need an account).
 * If the function has not answered after SLOW_CHECK_MS the state becomes "slow"; POLL_AFTER_SLOW_MS later the stored result is read once
 * instead of hanging, and a late answer from the function is still shown if the page is still open.
 * `stamp` / `requestedAt` are what THIS DEVICE remembers (a finished read today, a request in the last 14 days). They are only a fallback:
 * the page reads the server's own record (my_listing_check_state) so the state survives a reload and shows on other devices.
 * After every outcome the server record is refetched.
 * `onResult` gets the fresh status so the page can show it right away.
 */
export function useLiveCheck(
  opportunityId: string,
  slug: string | null,
  opts: { signedIn: boolean; onResult?: (app: ListingApp) => void; onRequireAuth?: (queued: boolean) => void },
) {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveCheckState>({ phase: "idle" });
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [stamp, setStamp] = useState<CheckStamp | null>(() => (opportunityId ? readCheckStamp(opportunityId) : null));
  const [requestedAt, setRequestedAt] = useState<Date | null>(() => (opportunityId ? readRequestStamp(opportunityId) : null));
  const busy = useRef(false);
  const mounted = useRef(true);
  const { signedIn, onResult, onRequireAuth } = opts;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (where: string) => {
      if (busy.current) return;
      busy.current = true;
      const started = performance.now();
      trackListing("check_requested", { where, signed_in: signedIn });
      setState({ phase: "running" });
      const set = (s: LiveCheckState) => {
        if (mounted.current) setState(s);
      };
      const refreshServer = () => void qc.invalidateQueries({ queryKey: myCheckStateKey(opportunityId, userId) });
      const noteRequested = () => {
        const now = new Date();
        writeRequestStamp(opportunityId, now);
        if (mounted.current) setRequestedAt(now);
        refreshServer();
      };
      const noteRead = (at: Date | null) => {
        writeCheckStamp(opportunityId, at);
        if (mounted.current) setStamp({ at });
        refreshServer();
      };
      const showResult = (app: ListingApp, view: CheckView, at: Date | null) => {
        onResult?.(app);
        noteRead(at);
        void qc.invalidateQueries({ queryKey: ["listing-status", slug] });
        void qc.invalidateQueries({ queryKey: ["directory-status-batch"] });
        set({ phase: "done", view, queued: false });
      };

      try {
        if (!signedIn) {
          // Live checks need an account: file the request, then ask them to sign in. The button stays so they can come back to it.
          const { queued } = await requestStatusCheckResult(opportunityId);
          trackListing("check_outcome", { where, outcome: "signed_out_queue", reason: null, queued, ms: Math.round(performance.now() - started) });
          // Say "queued" only when a request row really exists; otherwise just say a free account runs the check.
          set({ phase: "done", view: { kind: "denied", message: queued ? SIGNED_OUT_QUEUED_MESSAGE : SIGNED_OUT_CHECK_MESSAGE, queued: false }, queued });
          onRequireAuth?.(queued);
          return;
        }

        const call = runLiveCheck(opportunityId);
        const slow = setTimeout(() => set({ phase: "slow" }), SLOW_CHECK_MS);
        const res: CheckResponse | null | "timer" = await Promise.race([call, wait(SLOW_CHECK_MS + POLL_AFTER_SLOW_MS)]);
        clearTimeout(slow);

        if (res === "timer") {
          // Still no answer: read what is stored once, and let a late answer land if the page is still open.
          const stored = await qc
            .fetchQuery({ queryKey: ["listing-status", slug], queryFn: () => fetchListingStatus(slug ?? ""), staleTime: 0 })
            .catch(() => null);
          trackListing("check_outcome", { where, outcome: "slow", reason: null, queued: false, ms: Math.round(performance.now() - started) });
          if (stored && stored.status !== "unknown" && daysSince(stored.checked_on) === 0) {
            showResult(stored, { kind: "result", app: stored, changed: false }, new Date());
            return;
          }
          set({ phase: "done", view: { kind: "still_unknown", message: CHECK_LATE_LINE }, queued: false });
          refreshServer();
          // Late answer from the function itself.
          void call.then((late) => {
            const v = viewForCheck(late);
            if (v.kind === "result") showResult(v.app, v, new Date());
          });
          return;
        }

        let view: CheckView = viewForCheck(res);
        let queued = false;
        if (res?.outcome === "queued") {
          queued = true; // the function already filed it
        } else if (res === null || shouldQueue(res)) {
          // No answer at all (function not reachable) counts as the "error" reason: queue it for a person.
          const filed = await requestStatusCheckResult(opportunityId);
          queued = filed.queued;
          if (filed.noSite) view = { kind: "denied", message: NO_SITE_LINE, queued: false, reason: "no_site" };
          else if (!queued) view = { kind: "failed", message: "We couldn't run a check just now. Please try again later." };
        }
        trackListing("check_outcome", {
          where,
          outcome: res?.outcome ?? "unreachable",
          reason: res?.reason ?? null,
          queued,
          ms: Math.round(performance.now() - started),
        });
        if (queued) noteRequested();
        if (view.kind === "result") {
          // "Checked today" from the function means someone (maybe this student, in another tab) already checked: the time is unknown then.
          const cached = res?.outcome === "denied";
          showResult(view.app, view, cached ? (readCheckStamp(opportunityId)?.at ?? null) : new Date());
          return;
        }
        // A page that was read and still gave no answer also counts as today's check (the server limits it the same way): no second tap.
        if (view.kind === "still_unknown" && (res?.outcome === "ok" || res?.outcome === "unchanged")) noteRead(new Date());
        else if (res?.outcome === "denied" && res.checked_today) noteRead(readCheckStamp(opportunityId)?.at ?? null);
        else refreshServer();
        set({ phase: "done", view, queued });
      } finally {
        busy.current = false;
      }
    },
    [opportunityId, slug, signedIn, onResult, onRequireAuth, qc],
  );

  return { state, stamp, requestedAt, run };
}
