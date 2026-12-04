import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SavedAlertToggleStandalone } from "@/components/tracker/SavedAlertToggle";
import { STATUS_LOAD_ERROR, useListingStatus, useMyCheckState, useStudentReports } from "@/lib/stickiness/data";
import { checkPanel, isProgramListed, needsCheck, primaryAction, statusLine, studentReportLines, type ListingApp } from "@/lib/stickiness/logic";
import { cn } from "@/lib/utils";
import { CheckOutcome } from "./CheckOutcome";
import { useLiveCheck } from "./useLiveCheck";

export type FirstAction = "how_to_apply" | "tell_me" | "save" | "ask_check";

/**
 * The first screen of a listing: the status in plain words, ONE main button chosen by the status, and one quiet text link.
 *   open (accepting, rolling)   -> "How to apply", with a small bookmark button for plain Save
 *   anything else               -> "Save and tell me when it opens" (saves with the alert on); once saved, a "Saved" button and the bell
 *   not confirmed or out of date -> under it, a text link "Ask us to check their site"
 * Also owns the mobile sticky bar, which appears only after this block has scrolled out of view.
 * Height is reserved while the status loads so nothing below moves.
 */
export function ListingFirstScreen({
  opportunity,
  websiteUrl,
  phone,
  isSaved,
  signedIn,
  hasTabBar,
  onToggleSave,
  savePending,
  onTellMe,
  onFirstAction,
  onRequireAuth,
  onRequireApplyLink,
}: {
  opportunity: { id: string; slug: string | null; name: string };
  websiteUrl: string | null;
  /** Public phone, shown when we cannot check their site ourselves. */
  phone?: string | null;
  isSaved: boolean;
  signedIn: boolean;
  hasTabBar: boolean;
  /** Plain save / unsave (signed out opens the sign-in prompt). */
  onToggleSave: () => void;
  /** A save or unsave for this place is in flight. */
  savePending: boolean;
  /** "Save and tell me when it opens": signed out opens the sign-in prompt with the pending save; signed in saves the place. */
  onTellMe: () => void;
  onFirstAction: (which: FirstAction) => void;
  /** Signed out: "Ask us to check" files the request (when it can) and then calls this to open the sign-in prompt. */
  onRequireAuth?: (queued: boolean) => void;
  /**
   * Account gate: signed out, the direct application link is not put in the page. A tap on its stand-in calls this with the URL
   * (the sheet opens, and the link opens after sign-up). Undefined = no gate: the link shows as usual.
   */
  onRequireApplyLink?: (url: string) => void;
}) {
  const status = useListingStatus(opportunity.slug);
  const studentReports = useStudentReports(opportunity.id);
  const [fresh, setFresh] = useState<ListingApp | null>(null);
  const app: ListingApp | null | undefined = fresh ?? (status.isLoading ? undefined : (status.data ?? null));
  const loading = app === undefined;
  const statusFailed = !fresh && status.isError;
  const known = app ?? null;

  const onResult = useCallback((a: ListingApp) => setFresh(a), []);
  const { state: check, stamp, requestedAt, run } = useLiveCheck(opportunity.id, opportunity.slug, { signedIn, onResult, onRequireAuth });
  // What the server remembers (survives a reload and shows on other devices); this device's memory is only the fallback.
  const server = useMyCheckState(opportunity.id, signedIn);
  const serverPending = signedIn && server.isLoading;
  const panel = checkPanel(known, server.data, { checkedAt: stamp ? (stamp.at ?? "unknown_time") : null, requestedAt });

  // No website on file and (signed in) no stored page either: nothing to read, so say so at once and queue nothing.
  const noSite = !websiteUrl && server.data?.has_site !== true;
  const action = primaryAction(known);
  // The link stays until a read finished today or a request is open (then the explanation replaces it). Signed out it always stays:
  // the tap files the ask and opens the sign-in prompt. After a refusal or a failure it comes back so they can try again.
  const busy = check.phase === "running" || check.phase === "slow";
  const askable = !loading && !serverPending && !noSite && needsCheck(known) && panel.kind === "none" && !busy;
  const showOutcome = !serverPending && (panel.kind !== "none" || check.phase !== "idle" || (noSite && !loading && needsCheck(known)));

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
  const saveAndTellButton = (full: boolean) => (
    <Button type="button" onClick={onTellMe} disabled={savePending} className={cn(full && "w-full")}>
      {savePending ? <Loader2 className="animate-spin" /> : <Bell strokeWidth={1.75} />}
      Save and tell me when it opens
    </Button>
  );
  const savedButton = (full: boolean) => (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        onFirstAction("save");
        onToggleSave();
      }}
      disabled={savePending}
      aria-pressed
      title="Saved. Click to remove from your tracker."
      className={cn("bg-primary-soft hover:bg-primary-soft", full && "w-full")}
    >
      {savePending ? <Loader2 className="animate-spin" /> : <BookmarkCheck className="text-primary" strokeWidth={1.75} />}
      {savePending ? "Saving…" : "Saved"}
    </Button>
  );
  /** Small square bookmark for plain Save, next to "How to apply". */
  const bookmarkButton = (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn("h-10 w-10 shrink-0", isSaved && "bg-primary-soft hover:bg-primary-soft")}
      onClick={() => {
        onFirstAction("save");
        onToggleSave();
      }}
      disabled={savePending}
      aria-pressed={isSaved}
      aria-label={isSaved ? "Saved. Remove from your tracker" : "Save this place"}
      title={isSaved ? "Saved. Click to remove from your tracker." : "Save this place"}
    >
      {savePending ? <Loader2 className="animate-spin" /> : isSaved ? <BookmarkCheck className="text-primary" strokeWidth={1.75} /> : <Bookmark strokeWidth={1.75} />}
    </Button>
  );

  const systemLink = known && known.scope === "system_wide" && (known.status === "accepting" || known.status === "rolling") ? (known.source_url ?? known.apply_url) : null;
  // The direct application page, when the status carries one (and the system page link above is not already it).
  // An unknown status with a program page we read: the page itself, and the application link when we have one.
  const listed = isProgramListed(known);
  const programPage = listed ? (known?.program_page_url ?? null) : null;
  const directLink =
    !systemLink && known && (known.status === "accepting" || known.status === "rolling" || listed) && known.apply_url ? known.apply_url : null;
  const gatedApply = !signedIn && !!onRequireApplyLink;
  const linkText = systemLink ? "See the system page" : "Open the application page";
  const shownLink = systemLink ?? directLink;

  return (
    <>
      <div ref={blockRef} className="mt-5 space-y-3" data-testid="listing-first-screen">
        {/* Status in plain words. Height reserved so the actions below do not jump when it arrives. */}
        <div className="min-h-[2.75rem] text-body text-foreground sm:min-h-[1.75rem]" aria-live="polite">
          {loading ? (
            <Skeleton className="h-5 w-3/4 max-w-sm" />
          ) : (
            <p>
              {statusFailed ? STATUS_LOAD_ERROR : statusLine(known)}
              {statusFailed && (
                <>
                  {" "}
                  <button type="button" className="link" onClick={() => void status.refetch()}>
                    Try again
                  </button>
                </>
              )}
              {shownLink &&
                (gatedApply ? (
                  <>
                    {" "}
                    <button type="button" className="link" onClick={() => onRequireApplyLink?.(shownLink)}>
                      Sign up free to see the application page
                    </button>
                  </>
                ) : (
                  <>
                    {" "}
                    <a href={shownLink} target="_blank" rel="noopener noreferrer" className="link">
                      {linkText}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </>
                ))}
              {programPage && (
                <>
                  {" "}
                  <a href={programPage} target="_blank" rel="noopener noreferrer" className="link" data-testid="program-page-link">
                    See their volunteer page
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </>
              )}
            </p>
          )}
          {!loading &&
            !statusFailed &&
            studentReportLines(studentReports.data ?? null, known?.status).map((line) => (
              <p key={line} className="mt-1 text-meta text-muted-foreground" data-testid="student-report-line">
                {line}
              </p>
            ))}
        </div>

        {/* ONE main button. */}
        <div className="flex items-center gap-2">
          {loading ? (
            <Skeleton className="h-11 w-full sm:w-64" />
          ) : action === "apply" ? (
            <>
              {applyButton(false)}
              {bookmarkButton}
            </>
          ) : isSaved ? (
            savedButton(false)
          ) : (
            saveAndTellButton(false)
          )}
        </div>

        {!loading && status.data?.volunteer_email && (
          <p className="text-meta text-muted-foreground" data-testid="volunteer-office-email">
            Volunteer contact:{" "}
            <a href={`mailto:${status.data.volunteer_email}`} className="link">
              {status.data.volunteer_email}
            </a>
          </p>
        )}

        {/* A saved place that is not open gets the bell here (it also honors the "stop alerts" link from the email, so it stays mounted). */}
        {isSaved && (
          <div className={cn(action === "apply" && "hidden")}>
            <SavedAlertToggleStandalone opportunityId={opportunity.id} slug={opportunity.slug} honorStopLink className="mt-0" />
          </div>
        )}

        {/* The one quiet secondary action, or what became of it. */}
        <div className="min-h-[1.25rem] text-meta text-muted-foreground">
          {askable && (
            <button
              type="button"
              className="link"
              onClick={() => {
                onFirstAction("ask_check");
                void run("listing_hero");
              }}
            >
              Ask us to check their site
            </button>
          )}
          {showOutcome && (
            <CheckOutcome
              state={check}
              panel={panel}
              signedIn={signedIn}
              websiteUrl={websiteUrl}
              noSite={noSite && needsCheck(known)}
              phone={phone}
              opportunity={opportunity}
              onAskAgain={() => {
                onFirstAction("ask_check");
                void run("listing_ask_again");
              }}
            />
          )}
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
                {bookmarkButton}
                <div className="flex-1">{applyButton(true)}</div>
              </>
            ) : isSaved ? (
              <div className="flex-1">{savedButton(true)}</div>
            ) : (
              <div className="flex-1">{saveAndTellButton(true)}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
