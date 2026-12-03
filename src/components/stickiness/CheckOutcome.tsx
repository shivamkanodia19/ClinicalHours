import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  CAP_REASONS,
  CHECK_RUNNING_LINE,
  CHECK_SLOW_LINE,
  READ_NO_ANSWER_LINE,
  SIGNED_OUT_CHECK_MESSAGE,
  SIGNED_OUT_QUEUED_MESSAGE,
  checkedStampLine,
  requestedLine,
  type CheckPanel,
} from "@/lib/stickiness/logic";
import type { LiveCheckState } from "./useLiveCheck";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "their website";
  }
}

/**
 * What "Ask us to check" says while it runs and after. Inline, quiet, announced to screen readers.
 * `panel` is the saved state (from the server, falling back to this device): it is what a reload shows, and what the finished
 * check settles into, so the two never disagree. Only a refusal for a limit or a failure shows its own sentence.
 */
export function CheckOutcome({
  state,
  panel,
  signedIn,
  websiteUrl,
  className,
}: {
  state: LiveCheckState;
  panel: CheckPanel;
  signedIn: boolean;
  websiteUrl: string | null;
  className?: string;
}) {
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

  const saved = (changed: boolean) => {
    if (panel.kind === "checked") {
      return (
        <p>
          {panel.noAnswer ? `${READ_NO_ANSWER_LINE} ` : ""}
          {checkedStampLine(panel.at)}
          {changed ? " The status changed." : ""}
          {panel.noAnswer ? site : null}
        </p>
      );
    }
    if (panel.kind === "requested") return <p>{requestedLine(panel.on)}</p>;
    return null;
  };

  if (state.phase === "idle") {
    const p = saved(false);
    return p ? (
      <div role="status" aria-live="polite" className={className}>
        {p}
      </div>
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
  let body: ReactNode;
  if (!signedIn) {
    body = <p>{queued ? SIGNED_OUT_QUEUED_MESSAGE : SIGNED_OUT_CHECK_MESSAGE}</p>;
  } else if (view.kind === "denied" && view.reason && CAP_REASONS.has(view.reason)) {
    // A limit or a pause: exactly why, and when to try again.
    body = <p>{view.message}</p>;
  } else if (queued) {
    body = panel.kind === "requested" ? saved(false) : <p>{requestedLine(new Date())}</p>;
  } else if ((view.kind === "result" || view.kind === "still_unknown") && panel.kind === "checked") {
    body = saved(view.kind === "result" && view.changed);
  } else if (view.kind === "still_unknown") {
    body = (
      <p>
        {view.message}
        {site}
      </p>
    );
  } else {
    body = (
      <p>
        {"message" in view ? view.message : ""}
        {view.kind === "failed" ? site : null}
      </p>
    );
  }
  return (
    <div role="status" aria-live="polite" className={className}>
      {body}
    </div>
  );
}
