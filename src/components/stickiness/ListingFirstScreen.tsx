import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SavedAlertToggleStandalone } from "@/components/tracker/SavedAlertToggle";
import { useListingStatus } from "@/lib/stickiness/data";
import { needsCheck, primaryAction, statusLine, type ListingApp } from "@/lib/stickiness/logic";
import { cn } from "@/lib/utils";
import { CheckOutcome } from "./CheckOutcome";
import { useLiveCheck } from "./useLiveCheck";

export type FirstAction = "how_to_apply" | "tell_me" | "save" | "ask_check";

/**
 * The first screen of a listing on a phone: status in plain words, the one action that fits, Save, and (when we are not sure)
 * a quiet "Ask us to check". Also owns the mobile sticky bar, which appears only after this block has scrolled out of view.
 * Height is reserved while the status loads so nothing below moves.
 */
export function ListingFirstScreen({
  opportunity,
  websiteUrl,
  isSaved,
  signedIn,
  hasTabBar,
  saveButton,
  onTellMe,
  tellMePending,
  onSaveWithAlert,
  onFirstAction,
  onRequireAuth,
}: {
  opportunity: { id: string; slug: string | null; name: string };
  websiteUrl: string | null;
  isSaved: boolean;
  signedIn: boolean;
  hasTabBar: boolean;
  /** The page's Save button (same handler, same state). */
  saveButton: (full: boolean) => ReactNode;
  /** "Tell me when this opens": signed out opens the sign-in prompt with the pending save; signed in saves the place. */
  onTellMe: () => void;
  tellMePending: boolean;
  /** Save from "Save and tell me if it changes" (signed in only). */
  onSaveWithAlert: () => void;
  onFirstAction: (which: FirstAction) => void;
  /** Signed out: "Ask us to check" files the request and then calls this to open the sign-in prompt. */
  onRequireAuth?: () => void;
}) {
  const status = useListingStatus(opportunity.slug);
  const [fresh, setFresh] = useState<ListingApp | null>(null);
  const app: ListingApp | null | undefined = fresh ?? (status.isLoading ? undefined : (status.data ?? null));
  const loading = app === undefined;
  const known = app ?? null;

  const onResult = useCallback((a: ListingApp) => setFresh(a), []);
  const { state: check, stamp, run } = useLiveCheck(opportunity.id, opportunity.slug, { signedIn, onResult, onRequireAuth });

  const action = primaryAction(known);
  // The button stays until a check finished today (then a "Checked today at …" line replaces it). Signed out it always stays: the tap
  // queues the ask and opens the sign-in prompt. After a refusal or a failure it comes back so the student can try again.
  const canRetry = check.phase === "done" && !check.queued && check.view.kind !== "result";
  const askable = !loading && needsCheck(known) && !stamp && (check.phase === "idle" || !signedIn || canRetry);

  // Sticky bar: only once the in-flow block has scrolled up past the top of the screen.
  const blockRef = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = blockRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.bottom < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const applyButton = (full: boolean) => (
    <Button asChild className={cn(full && "w-full")}>
      <a href="#how-to-apply" onClick={() => onFirstAction("how_to_apply")}>
        How to apply
      </a>
    </Button>
  );
  const tellMeButton = (full: boolean) => (
    <Button type="button" onClick={onTellMe} disabled={tellMePending} className={cn(full && "w-full")}>
      {tellMePending ? <Loader2 className="animate-spin" /> : <Bell strokeWidth={1.75} />}
      Tell me when this opens
    </Button>
  );

  return (
    <>
      <div ref={blockRef} className="mt-5 space-y-3" data-testid="listing-first-screen">
        {/* Status in plain words. Height reserved so the actions below do not jump when it arrives. */}
        <div className="min-h-[2.75rem] text-body text-foreground sm:min-h-[1.75rem]" aria-live="polite">
          {loading ? <Skeleton className="h-5 w-3/4 max-w-sm" /> : <p>{statusLine(known)}</p>}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {loading ? (
            <Skeleton className="h-11 w-full sm:w-56" />
          ) : action === "apply" ? (
            applyButton(false)
          ) : isSaved ? null : (
            tellMeButton(false)
          )}
          <div className="sm:hidden">{saveButton(true)}</div>
        </div>

        {/* A saved place gets the bell here (it also honors the "stop alerts" link from the email, so it stays mounted). */}
        {isSaved && (
          <div className={cn(action === "apply" && "hidden")}>
            <SavedAlertToggleStandalone opportunityId={opportunity.id} slug={opportunity.slug} honorStopLink className="mt-0" />
          </div>
        )}

        <div className="min-h-[1.25rem] text-meta text-muted-foreground">
          {askable && (
            <p>
              {known && known.status !== "unknown" ? "Checked a while ago." : "Not confirmed yet."}{" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  onFirstAction("ask_check");
                  void run("listing_hero");
                }}
              >
                Ask us to check
              </button>
            </p>
          )}
          <CheckOutcome state={check} stamp={stamp} signedIn={signedIn} isSaved={isSaved} websiteUrl={websiteUrl} onSave={onSaveWithAlert} />
        </div>
      </div>

      {/* Mobile sticky bar: after the block above leaves the screen. */}
      {past && !loading && (
        <div
          className="fixed inset-x-0 z-30 border-t border-border bg-background p-3 sm:hidden"
          style={{
            bottom: hasTabBar ? "calc(56px + env(safe-area-inset-bottom))" : 0,
            paddingBottom: hasTabBar ? undefined : "calc(0.75rem + env(safe-area-inset-bottom))",
          }}
        >
          <div className="flex gap-2">
            {action === "apply" ? (
              <>
                <div className="flex-1">{saveButton(true)}</div>
                <div className="flex-1">{applyButton(true)}</div>
              </>
            ) : isSaved ? (
              <div className="flex-1">{saveButton(true)}</div>
            ) : (
              <div className="flex-1">{tellMeButton(true)}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
