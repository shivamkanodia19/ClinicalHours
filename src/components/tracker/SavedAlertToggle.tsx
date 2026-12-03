import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { EmailReachHint } from "@/components/profile/EmailReachHint";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { trackFeature } from "@/lib/tracking";
import { alertLabel, alertPromise, useAlertFlags } from "@/lib/savedAlerts";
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
  className,
}: {
  opportunityId: string | null;
  slug: string | null;
  trackerStatus?: string;
  /** Listing page: `?alerts=off` (the "Stop alerts for this place" link in the email) turns the bell off. */
  honorStopLink?: boolean;
  className?: string;
}) {
  const { data } = useDirectoryStatus(slug);
  const { isOn, setOn, enabled, isLoading } = useAlertFlags();
  const { configured } = useEmailConfigured();
  const [params] = useSearchParams();
  const handledStop = useRef(false);
  const stop = honorStopLink && params.get("alerts") === "off";

  useEffect(() => {
    if (!stop || handledStop.current || !opportunityId || !enabled || isLoading) return;
    handledStop.current = true;
    void setOn(opportunityId, false).then((ok) => ok && toast.success("Alerts are off for this place."));
  }, [stop, opportunityId, enabled, isLoading, setOn]);

  if (!opportunityId || !enabled) return null;
  if (trackerStatus && DONE.has(trackerStatus)) return null;

  const on = isOn(opportunityId);
  const label = alertLabel(data?.status, on, configured, data?.scope);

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
