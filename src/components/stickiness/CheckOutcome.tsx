import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNED_OUT_CHECK_MESSAGE } from "@/lib/stickiness/logic";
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
  className,
}: {
  state: LiveCheckState;
  signedIn: boolean;
  isSaved: boolean;
  websiteUrl: string | null;
  /** Save the place with the bell on ("Tell me if it changes"). Only offered to signed-in students who have not saved it. */
  onSave?: () => void;
  className?: string;
}) {
  if (state.phase === "idle") return null;
  if (state.phase === "running") {
    return (
      <p role="status" aria-live="polite" className={className}>
        <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin align-[-2px]" aria-hidden />
        Reading their site…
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
      ) : queued ? (
        <p>
          Requested. We'll check their site in the next few days and show the result here
          {signedIn && isSaved ? " and on your dashboard" : ""}.
        </p>
      ) : view.kind === "result" ? (
        <p>Checked just now.{view.changed ? " The status changed." : ""}</p>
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
