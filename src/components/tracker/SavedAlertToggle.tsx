import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { EmailReachHint } from "@/components/profile/EmailReachHint";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { trackFeature } from "@/lib/tracking";
import { alertLabel, alertPromise, CANNOT_CHECK, useAlertFlags, useUncheckableSaved } from "@/lib/savedAlerts";
import { cn } from "@/lib/utils";
import { DirectoryStatusProvider, useDirectoryStatus } from "./DirectoryStatus";

/** Tracker statuses where an opening no longer matters (applied or finished). */
const DONE = new Set(["Applied", "Waiting", "Interview", "Accepted", "Rejected", "Archived"]);

/**
 * "Tell me when it opens" for one saved place. On by default. Status-aware: a place that is already accepting
 * just says so; any other place shows the bell. Needs a DirectoryStatusProvider above it (the tracker grid and
 * dashboard have one; use SavedAlertToggleStandalone elsewhere).
 */
export function SavedAlertToggle({
  opportunityId,
  slug,
  trackerStatus,
  honorStopLink = false,
  compact = false,
  className,
}: {
  opportunityId: string | null;
  slug: string | null;
  trackerStatus?: string;
  /** Listing page: `?alerts=off` (the "Stop alerts for this place" link in the email) turns the bell off. */
  honorStopLink?: boolean;
  /** Tracker rows: just the bell, next to the status chip (the text is its label and tooltip), so a row has one status line, not three. */
  compact?: boolean;
  className?: string;
}) {
  const { data } = useDirectoryStatus(slug);
  const { isOn, setOn, enabled, isLoading, loadError } = useAlertFlags();
  const { configured } = useEmailConfigured();
  const uncheckable = useUncheckableSaved();
  const [params] = useSearchParams();
  const handledStop = useRef(false);
  const stop = honorStopLink && params.get("alerts") === "off";

  useEffect(() => {
    if (!stop || handledStop.current || !opportunityId || !enabled || isLoading) return;
    handledStop.current = true;
    void setOn(opportunityId, false).then((ok) => ok && toast.success("Alerts are off for this place."));
  }, [stop, opportunityId, enabled, isLoading, setOn]);

  // Unknown bell state (the read failed): show nothing rather than a bell that may be wrong.
  if (!opportunityId || !enabled || loadError) return null;
  if (trackerStatus && DONE.has(trackerStatus)) return null;

  const on = isOn(opportunityId);
  const label = alertLabel(data?.status, on, configured, data?.scope);

  // Never crawled and not known to be open: no alert can fire, so no bell, just the plain line.
  if (uncheckable.has(opportunityId) && label.bell) {
    if (compact) {
      return (
        <span
          className={cn("inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground", className)}
          role="img"
          aria-label={CANNOT_CHECK}
          title={CANNOT_CHECK}
        >
          <BellOff className="h-3.5 w-3.5" aria-hidden />
        </span>
      );
    }
    return <p className={cn("mt-1 text-meta text-muted-foreground", className)}>{CANNOT_CHECK}</p>;
  }

  if (compact) {
    // The status chip already says "taking applications"; only a place that is not open needs the bell.
    if (!label.bell) return null;
    const tip = `${label.text}${label.detail ? `. ${label.detail}` : ""}`;
    return (
      <button
        type="button"
        className={cn("inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground", className)}
        disabled={isLoading}
        aria-pressed={on}
        aria-label={on ? `Alerts on for this place: ${tip}. Tap to turn off.` : "Alerts off for this place. Tap to turn on."}
        title={on ? `${tip}. Tap to turn off.` : "Tell me when it opens"}
        onClick={() => {
          trackFeature("tracker", on ? "open_alert_off" : "open_alert_on");
          void setOn(opportunityId, !on);
        }}
      >
        {on ? <Bell className="h-3.5 w-3.5 text-primary" aria-hidden /> : <BellOff className="h-3.5 w-3.5" aria-hidden />}
      </button>
    );
  }

  if (!label.bell) return <p className={cn("mt-1 text-meta text-muted-foreground", className)}>{label.text}</p>;

  return (
    <div className={cn("mt-1", className)}>
      <button
        type="button"
        className="inline-flex items-center gap-1 text-meta text-muted-foreground transition-colors duration-150 hover:text-foreground"
        disabled={isLoading}
        aria-pressed={on}
        title={on ? `${alertPromise(configured)} Tap to turn off.` : undefined}
        onClick={() => {
          trackFeature("tracker", on ? "open_alert_off" : "open_alert_on");
          void setOn(opportunityId, !on);
        }}
      >
        {on ? <Bell className="h-3.5 w-3.5 text-primary" aria-hidden /> : <BellOff className="h-3.5 w-3.5" aria-hidden />}
        <span>{label.text}</span>
      </button>
      {on && label.detail && <p className="text-meta text-muted-foreground">{label.detail}</p>}
      {on && <EmailReachHint kind="saved_alerts" className="mt-0.5" />}
    </div>
  );
}

/** For pages without a directory status provider (the listing page). */
export function SavedAlertToggleStandalone(props: Parameters<typeof SavedAlertToggle>[0]) {
  return (
    <DirectoryStatusProvider slugs={[props.slug]}>
      <SavedAlertToggle {...props} />
    </DirectoryStatusProvider>
  );
}
