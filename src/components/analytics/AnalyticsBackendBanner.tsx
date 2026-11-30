import { DatabaseZap } from "lucide-react";

interface AnalyticsBackendBannerProps {
  show?: boolean;
}

/**
 * Shown when the v2 analytics RPCs are missing from the database (the
 * analytics_v2 migration has not been applied yet).
 */
export default function AnalyticsBackendBanner({ show = true }: AnalyticsBackendBannerProps) {
  if (!show) return null;

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/[0.07] px-4 py-3.5"
    >
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-warning/30 bg-warning/10 text-warning">
        <DatabaseZap className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-medium text-foreground">Analytics backend not yet migrated</p>
        <p className="text-muted-foreground">
          The student analytics functions don&apos;t exist in the database yet, so reports can&apos;t load. Apply{" "}
          <code className="rounded bg-surface-overlay px-1 py-0.5 font-mono text-xs text-foreground">
            supabase/migrations/20261130000001_analytics_v2.sql
          </code>
          , deploy the <code className="rounded bg-surface-overlay px-1 py-0.5 font-mono text-xs text-foreground">track</code>{" "}
          edge function, then reload. Steps are in{" "}
          <code className="rounded bg-surface-overlay px-1 py-0.5 font-mono text-xs text-foreground">docs/revamp/tracking.md</code>.
        </p>
      </div>
    </div>
  );
}
