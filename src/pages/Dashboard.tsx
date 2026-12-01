import { useMemo } from "react";
import { PageShell } from "@/components/layout/PageShell";
import { SEO } from "@/components/SEO";
import HeroBanner from "@/components/HeroBanner";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useDashboardData } from "@/components/dashboard/useDashboardData";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { NextStepCard } from "@/components/dashboard/NextStepCard";
import { HoursProgressCard } from "@/components/dashboard/HoursProgressCard";
import { ThisWeekCard } from "@/components/dashboard/ThisWeekCard";
import { RecommendedStrip } from "@/components/dashboard/RecommendedStrip";
import { JourneyChip } from "@/components/profile/JourneyChip";
import { NearbyOpenings } from "@/components/profile/NearbyOpenings";
import { BenchmarkCard } from "@/components/profile/BenchmarkCard";
import { JournalQuickCard } from "@/components/journal/JournalQuickCard";
import { useJournalSummary } from "@/components/journal/useJournal";
import { useTrackerRows } from "@/components/tracker/useTrackerData";
import { TrackerSummaryCard } from "@/components/tracker/TrackerSummaryCard";

const Dashboard = () => {
  const { user, isGuest } = useAuth();
  const { isPremium } = usePremiumStatus();
  const data = useDashboardData();
  const journalCount = useJournalSummary().data?.count ?? 0;
  const { rows: trackerRows } = useTrackerRows();
  const customTracked = trackerRows.filter((r) => r.kind === "custom").length;
  const savedCount = data.opportunities.length + customTracked;

  const firstName = useMemo(() => {
    if (isGuest || !user) return undefined;
    const full = (user.user_metadata?.full_name || user.user_metadata?.name || "") as string;
    if (full.trim()) return full.trim().split(/\s+/)[0];
    return undefined;
  }, [user, isGuest]);

  const savedIds = useMemo(() => new Set(data.opportunities.map((o) => o.opportunityId)), [data.opportunities]);

  const signedIn = data.signedIn;

  return (
    <PageShell>
      <SEO title="Dashboard" description="Your clinical hours, saved opportunities and reflections in one place." path="/dashboard" noindex />

      <HeroBanner
        firstName={firstName}
        isGuest={isGuest || !user}
        totalHours={data.totalHours}
        savedCount={data.opportunities.length}
      />

      {!data.loading && (
        <div className="mb-6">
          <NextStepCard
            isGuest={!signedIn}
            hasLocation={data.profile.hasLocation}
            savedCount={savedCount}
            totalHours={data.totalHours}
            reflectionCount={data.reflections.length + journalCount}
            isPremium={isPremium}
            onDismiss={signedIn && !data.profile.dashboardTutorialComplete ? () => void data.markTutorialComplete() : undefined}
          />
        </div>
      )}

      {signedIn && <JourneyChip className="mb-6" />}

      {data.loading ? (
        <DashboardSkeleton />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-8">
            <HoursProgressCard totalHours={data.totalHours} entries={data.hourEntries} />
            <JournalQuickCard />
            <TrackerSummaryCard />
            <RecommendedStrip savedOpportunityIds={savedIds} onSave={signedIn ? data.saveOpportunity : undefined} />
          </div>
          <aside className="min-w-0 space-y-6 lg:col-span-4" aria-label="Nearby openings and this week">
            <NearbyOpenings />
            <BenchmarkCard />
            <ThisWeekCard entries={data.hourEntries} opportunities={data.opportunities} />
          </aside>
        </div>
      )}
    </PageShell>
  );
};

export default Dashboard;
