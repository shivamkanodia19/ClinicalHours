import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SavedPlacesCard } from "@/components/dashboard/SavedPlacesCard";
import { PageShell } from "@/components/layout/PageShell";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import HeroBanner from "@/components/HeroBanner";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useDashboardData } from "@/components/dashboard/useDashboardData";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { NextStepCard } from "@/components/dashboard/NextStepCard";
import { HoursProgressCard } from "@/components/dashboard/HoursProgressCard";
import { ThisWeekCard } from "@/components/dashboard/ThisWeekCard";
import { TourPrompt } from "@/components/tour/TourPrompt";
import { FirstRunFlow } from "@/components/onboarding/FirstRunFlow";
import { NearbyOpenings } from "@/components/profile/NearbyOpenings";
import { BenchmarkCard } from "@/components/profile/BenchmarkCard";
import { JournalQuickCard } from "@/components/journal/JournalQuickCard";
import { useJournalSummary } from "@/components/journal/useJournal";
import { normalizePath, usesAmcas } from "@/lib/path";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { pickFirstName } from "@/components/dashboard/dashboardValue";
import { useTrackerRows } from "@/components/tracker/useTrackerData";
import { TrackerSummaryCard } from "@/components/tracker/TrackerSummaryCard";

const Dashboard = () => {
  const { user, isGuest } = useAuth();
  const { isPremium } = usePremiumStatus();
  const data = useDashboardData();
  const journalCount = useJournalSummary().data?.count ?? 0;
  const { rows: trackerRows, isLoading: trackerLoading } = useTrackerRows();
  const customTracked = trackerRows.filter((r) => r.kind === "custom").length;
  // The tracker query refreshes on every save/unsave; the dashboard fetch only on mount.
  const savedCount = trackerLoading ? data.opportunities.length + customTracked : trackerRows.length;
  const { profile } = useStudentProfile();
  const path = normalizePath(profile?.pre_med_track);

  const firstName = useMemo(() => {
    if (isGuest || !user) return undefined;
    return pickFirstName(profile?.full_name, user.user_metadata as Record<string, unknown> | undefined);
  }, [user, isGuest, profile?.full_name]);


  const signedIn = data.signedIn;

  return (
    <PageShell>
      <SEO title="Dashboard" description="Your clinical hours, saved opportunities and reflections in one place." path="/dashboard" noindex />

      <FirstRunFlow />

      <HeroBanner
        firstName={firstName}
        isGuest={!data.loading && (isGuest || !user)}
        loading={data.loading || data.loadError}
        totalHours={data.totalHours}
        savedCount={data.opportunities.length}
      />

      <TourPrompt />

      {/* Guests already get the hero CTA; the next-step card is for signed-in students. */}
      {!data.loading && !data.loadError && signedIn && (
        <div className="mb-6">
          <NextStepCard
            isGuest={!signedIn}
            hasLocation={data.profile.hasLocation}
            savedCount={savedCount}
            totalHours={data.totalHours}
            journalCount={journalCount}
            onDismiss={signedIn && !data.profile.dashboardTutorialComplete ? () => void data.markTutorialComplete() : undefined}
          />
        </div>
      )}

      {data.loading ? (
        <DashboardSkeleton />
      ) : data.loadError ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-6">
          <p className="text-ui font-medium text-foreground">Couldn't load your dashboard. Your data is safe.</p>
          <Button className="mt-3" size="sm" variant="secondary" onClick={data.refresh}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-8">
            <HoursProgressCard totalHours={data.totalHours} entries={data.hourEntries} />
            <SavedPlacesCard />
            <JournalQuickCard />
            <TrackerSummaryCard />
          </div>
          <aside className="min-w-0 space-y-6 lg:col-span-4" aria-label="Nearby openings and this week">
            <NearbyOpenings />
            <BenchmarkCard totalHours={data.totalHours} />
            <ThisWeekCard entries={data.hourEntries} trackerRows={trackerRows} trackerLoading={trackerLoading} />
          </aside>
        </div>
      )}

      {/* Upsell stays below the core cards, as one quiet line. */}
      {!data.loading && signedIn && !isPremium && (
        <p className="mt-10 text-meta text-muted-foreground">
          {usesAmcas(path) ? "Premium adds an AMCAS experience writer and school list tools." : "Premium adds an experience writer and school list tools."} Searching and logging hours stay free.{" "}
          <Link to="/premium" className="link">
            See what's included
          </Link>
        </p>
      )}
    </PageShell>
  );
};

export default Dashboard;
