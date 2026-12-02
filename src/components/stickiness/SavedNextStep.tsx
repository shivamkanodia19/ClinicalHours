import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useDirectoryStatus } from "@/components/tracker/DirectoryStatus";
import { savedNextStep } from "@/lib/tracker/nextStep";
import type { TrackerRow } from "@/lib/tracker/rows";
import { trackListing } from "@/lib/stickiness/data";
import { CheckOutcome } from "./CheckOutcome";
import { useLiveCheck } from "./useLiveCheck";

/**
 * One suggested next step for a place still at "Saved" (needs a DirectoryStatusProvider above it):
 *  open -> Apply (opens their link; when you come back it asks "Did you apply?"),
 *  unknown -> Ask us to check, opening soon with a date -> Add reminder for that date.
 */
export function SavedNextStep({
  row,
  updateCell,
}: {
  row: TrackerRow;
  updateCell: (row: TrackerRow, field: "status" | "followUp", value: string) => Promise<boolean>;
}) {
  const { data, isLoading, isError } = useDirectoryStatus(row.kind === "clinicalhours" ? row.slug : null);
  const step = savedNextStep(row, isLoading || isError ? undefined : data);
  const { state: check, stamp, run } = useLiveCheck(row.opportunityId ?? "", row.slug, { signedIn: true });
  const [phase, setPhase] = useState<"idle" | "away" | "asking" | "dismissed">("idle");
  const left = useRef(false);

  // After "Apply" opens their site in a new tab: when this tab is back in front, ask once whether they applied.
  useEffect(() => {
    if (phase !== "away") return;
    const gone = () => {
      left.current = true;
    };
    const back = () => {
      if (left.current && document.visibilityState === "visible") setPhase("asking");
    };
    const vis = () => (document.visibilityState === "hidden" ? gone() : back());
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("blur", gone);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("blur", gone);
      window.removeEventListener("focus", back);
    };
  }, [phase]);

  if (phase === "asking") {
    return (
      <span className="mt-1 flex flex-wrap items-center gap-x-2 text-meta" role="group" aria-label={`Did you apply to ${row.name}?`}>
        <span className="text-foreground">Did you apply?</span>
        <button
          type="button"
          className="link"
          onClick={() => {
            trackListing("next_step_clicked", { step: "mark_applied" });
            setPhase("dismissed");
            void updateCell(row, "status", "Applied");
          }}
        >
          Yes, mark Applied
        </button>
        <button type="button" className="link" onClick={() => setPhase("dismissed")}>
          Not yet
        </button>
      </span>
    );
  }
  if (!step || phase === "dismissed") return null;

  if (step.kind === "ask_check") {
    // Running, finished today ("Checked today at 10:42 AM. You can check again tomorrow." replaces the button), or refused with a reason.
    const canRetry = check.phase === "done" && !check.queued && check.view.kind !== "result";
    if ((check.phase !== "idle" && !canRetry) || stamp) {
      return <CheckOutcome state={check} stamp={stamp} signedIn isSaved websiteUrl={row.website} className="mt-1 text-meta text-muted-foreground" />;
    }
    return (
      <span className="mt-1 flex flex-col text-meta">
        {canRetry && <CheckOutcome state={check} stamp={stamp} signedIn isSaved websiteUrl={row.website} className="text-muted-foreground" />}
        <button
          type="button"
          className="link self-start"
          disabled={!row.opportunityId}
          onClick={() => {
            trackListing("next_step_clicked", { step: "ask_check" });
            void run("saved_row");
          }}
        >
          {step.label}
        </button>
      </span>
    );
  }

  if (step.kind === "remind") {
    return (
      <span className="mt-1 flex text-meta">
        <button
          type="button"
          className="link"
          onClick={() => {
            trackListing("next_step_clicked", { step: "remind" });
            void updateCell(row, "followUp", step.date);
          }}
        >
          {step.label}
        </button>
      </span>
    );
  }

  // apply
  const onApply = () => {
    trackListing("next_step_clicked", { step: "apply" });
    if (step.url) setPhase("away");
  };
  return (
    <span className="mt-1 flex text-meta">
      {step.url ? (
        <a href={step.url} target="_blank" rel="noopener noreferrer" className="link" onClick={onApply}>
          {step.label}
          <span className="sr-only"> to {row.name} (opens in a new tab)</span>
        </a>
      ) : (
        <Link to={`/opportunities/${row.slug ?? ""}#how-to-apply`} className="link" onClick={onApply}>
          {step.label}
          <span className="sr-only"> to {row.name}</span>
        </Link>
      )}
    </span>
  );
}
