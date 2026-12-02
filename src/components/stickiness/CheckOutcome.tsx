import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CHECK_RUNNING_LINE, CHECK_SLOW_LINE, SIGNED_OUT_CHECK_MESSAGE, checkedStampLine } from "@/lib/stickiness/logic";
import type { CheckStamp } from "@/lib/stickiness/storage";
import type { LiveCheckState } from "./useLiveCheck";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "their website";
  }
}

/** What "Ask us to check" says while it runs and after. Inline, quiet, announced to screen readers. */
export function CheckOutcome({
  state,
  signedIn,
  isSaved,
  websiteUrl,
  onSave,
  stamp,
  className,
}: {
  state: LiveCheckState;
  /** Set once a check finished today: shown in place of the button. */
  stamp?: CheckStamp | null;
  signedIn: boolean;
  isSaved: boolean;
  websiteUrl: string | null;
  /** Save the place with the bell on ("Tell me if it changes"). Only offered to signed-in students who have not saved it. */
  onSave?: () => void;
  className?: string;
}) {
  if (state.phase === "idle") {
    return stamp ? (
      <p role="status" aria-live="polite" className={className}>
        {checkedStampLine(stamp.at)}
      </p>
    ) : null;
  }
  if (state.phase === "running" || state.phase === "slow") {
    return (
      <p role="status" aria-live="polite" className={className}>
        <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin align-[-2px]" aria-hidden />
        {state.phase === "running" ? CHECK_RUNNING_LINE : CHECK_SLOW_LINE}
      </p>
    );
  }
  const { view, queued } = state;
  const site = websiteUrl ? (
    <>
      {" "}
      Here's their site:{" "}
      <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="link break-all">
        {hostOf(websiteUrl)}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </>
  ) : null;
  const offer = signedIn && !isSaved && onSave && (view.kind === "result" || view.kind === "still_unknown" || queued);
  return (
    <div role="status" aria-live="polite" className={className}>
      {queued && !signedIn ? (
        <p>{SIGNED_OUT_CHECK_MESSAGE}</p>
      ) : queued && view.kind === "denied" ? (
        // The reason and when to try again, already worded by denialLine.
        <p>{view.message}</p>
      ) : queued ? (
        <p>
          Requested. We'll check their site in the next few days and show the result here
          {signedIn && isSaved ? " and on your dashboard" : ""}.
        </p>
      ) : view.kind === "result" ? (
        <p>
          {checkedStampLine(stamp?.at ?? null)}
          {view.changed ? " The status changed." : ""}
        </p>
      ) : view.kind === "still_unknown" ? (
        <p>
          {view.message}
          {site}
        </p>
      ) : (
        <p>
          {view.message}
          {view.kind === "failed" ? site : null}
        </p>
      )}
      {offer && (
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onSave}>
          Save and tell me if it changes
        </Button>
      )}
    </div>
  );
}
