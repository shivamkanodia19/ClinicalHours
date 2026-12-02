import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { requestStatusCheck, runLiveCheck, trackListing } from "@/lib/stickiness/data";
import { shouldQueue, viewForCheck, type CheckView, type ListingApp } from "@/lib/stickiness/logic";

export type LiveCheckState =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "done"; view: CheckView; queued: boolean };

/**
 * "Ask us to check": runs the check-listing function (a few seconds, reads their page, no AI), and when the function says a person
 * should look later (paused, no page stored, caps, error) files the request through request_status_check.
 * `onResult` gets the fresh status so the page can show it right away.
 */
export function useLiveCheck(opportunityId: string, slug: string | null, opts: { signedIn: boolean; onResult?: (app: ListingApp) => void }) {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveCheckState>({ phase: "idle" });
  const busy = useRef(false);
  const { signedIn, onResult } = opts;

  const run = useCallback(
    async (where: string) => {
      if (busy.current) return;
      busy.current = true;
      const started = performance.now();
      trackListing("check_requested", { where, signed_in: signedIn });
      setState({ phase: "running" });
      try {
        const res = await runLiveCheck(opportunityId);
        let view = viewForCheck(res);
        let queued = false;
        // No answer at all (function not reachable) counts as the "error" reason: queue it for a person.
        if (res === null || shouldQueue(res)) {
          queued = await requestStatusCheck(opportunityId);
          if (!queued) view = { kind: "failed", message: "We couldn't run a check just now. Please try again later." };
        }
        trackListing("check_outcome", {
          where,
          outcome: res?.outcome ?? "unreachable",
          reason: res?.reason ?? null,
          queued,
          ms: Math.round(performance.now() - started),
        });
        if (view.kind === "result") {
          onResult?.(view.app);
          void qc.invalidateQueries({ queryKey: ["listing-status", slug] });
          void qc.invalidateQueries({ queryKey: ["directory-status-batch"] });
        }
        setState({ phase: "done", view, queued });
      } finally {
        busy.current = false;
      }
    },
    [opportunityId, slug, signedIn, onResult, qc],
  );

  return { state, run };
}
