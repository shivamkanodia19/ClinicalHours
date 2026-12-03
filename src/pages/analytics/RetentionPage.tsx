import { useState } from "react";
import { AnalyticsHeader } from "@/components/analytics/AnalyticsHeader";
import { ReportCard, ReportState, BodySkeleton } from "@/components/analytics/ReportCard";
import { RetentionHeatmap } from "@/components/analytics/RetentionHeatmap";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRetention } from "@/lib/analytics/hooks";

const WEEK_OPTIONS = [8, 12, 26, 52];

export default function RetentionPage() {
  const [weeks, setWeeks] = useState(12);
  const retention = useRetention(weeks);

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        title="Retention"
        range={false}
        description="Weekly signup cohorts and the share of each cohort active in every week after signing up."
        actions={
          <Select value={String(weeks)} onValueChange={(v) => setWeeks(Number(v))}>
            <SelectTrigger className="h-9 w-[9.5rem]" aria-label="Number of cohort weeks">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WEEK_OPTIONS.map((w) => (
                <SelectItem key={w} value={String(w)}>
                  Last {w} weeks
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <ReportCard
        title="Cohort retention"
        info="Cohort = students grouped by the Central-time week (Monday) they signed up. A student is active in a week if they had a clean event, saved an opportunity, logged hours, or signed in that week. Week 0 is 100% by definition. Empty cells are weeks the cohort hasn't reached yet. The Oct 30 – Nov 23 data gap lowers the weeks it covers."
        description="Percent of each cohort active in week N after signup"
      >
        <ReportState query={retention} skeleton={<BodySkeleton rows={8} />}>
          {(cells) => <RetentionHeatmap cells={cells} weeks={weeks} />}
        </ReportState>
      </ReportCard>
    </div>
  );
}
