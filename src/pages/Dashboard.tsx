import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SavedPlacesCard } from "@/components/dashboard/SavedPlacesCard";
import { SavedChangesCard } from "@/components/dashboard/SavedChangesCard";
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
import { InlineSetupCard } from "@/components/onboarding/SetupCard";
import { useSetupCard } from "@/components/onboarding/useSetupCard";
import { HoursImportDialog } from "@/components/hours/HoursImportDialog";
import { ImportPrompt } from "@/components/hours/ImportPrompt";
import { HeardAboutPopup } from "@/components/onboarding/HeardAboutPopup";
import { ShiftsToConfirmCard } from "@/components/shifts/ShiftsToConfirmCard";
import { useShifts } from "@/components/shifts/useShifts";
import { HoursStartCard } from "@/components/dashboard/HoursStartCard";
import { isFirstDay, topPrompt } from "@/components/dashboard/promptOrder";
import { NearbyOpenings } from "@/components/profile/NearbyOpenings";
import { BenchmarkCard } from "@/components/profile/BenchmarkCard";
import { JournalQuickCard } from "@/components/journal/JournalQuickCard";
import { useJournalSummary } from "@/components/journal/useJournal";
import { FeedbackCard } from "@/components/feedback/FeedbackCard";
import { FeedbackMilestone } from "@/components/feedback/FeedbackMilestone";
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
  const setup = useSetupCard("inline");
  const [importOpen, setImportOpen] = useState(false);
  const [importSource, setImportSource] = useState("dashboard_card");
  const openImport = (source: string) => {
    setImportSource(source);
    setImportOpen(true);
  };
  const noHours = !data.loading && !data.loadError && signedIn && data.totalHours === 0;
  const { pending: pendingShifts } = useShifts();
  // One prompt at a time, at the top, in this order: setup card -> add your hours -> shifts to confirm -> nothing.
  const prompt = topPrompt({ setupVisible: setup.visible, noHours, pendingShifts: signedIn ? pendingShifts.length : 0 });
  const loaded = !data.loading && !data.loadError && signedIn;
  // Day one with no hours: only the setup line and the start card ask for anything. The tour, benchmark, application year, journal box,
  // empty tracker link, feedback and Premium line wait until the student has logged hours or comes back on a later day.
  const settled = data.totalHours > 0 || !isFirstDay(user?.created_at);

  return (
    <PageShell>
      <SEO title="Dashboard" description="Your clinical hours, saved opportunities and reflections in one place." path="/dashboard" noindex />

      <InlineSetupCard state={setup} />

      <HeroBanner
        firstName={firstName}
        isGuest={!data.loading && (isGuest || !user)}
        loading={data.loading || data.loadError}
        totalHours={data.totalHours}
        savedCount={data.opportunities.length}
      />

      {!setup.visible && settled && <TourPrompt />}

      {prompt === "start" && (
        <div className="mb-6">
          <HoursStartCard onImport={() => openImport("dashboard_card")} />
        </div>
      )}
      {prompt === "shifts" && loaded && (
        <div className="mb-6 empty:hidden">
          <ShiftsToConfirmCard onChanged={data.refresh} />
        </div>
      )}
      {prompt === null && loaded && (
        <>
          <FeedbackMilestone sessions={data.hourEntries.length} saved={savedCount} />
          <div className="mb-6 empty:hidden">
            <NextStepCard
              isGuest={!signedIn}
              hasLocation={data.profile.hasLocation}
              savedCount={savedCount}
              totalHours={data.totalHours}
              journalCount={journalCount}
            />
          </div>
        </>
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
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-6 lg:col-span-8">
              <HoursProgressCard totalHours={data.totalHours} entries={data.hourEntries} onImport={() => openImport("dashboard_progress")} quiet={!settled} />
              <SavedChangesCard />
              <SavedPlacesCard />
              {(settled || trackerRows.length > 0) && <TrackerSummaryCard />}
            </div>
            <aside className="min-w-0 space-y-6 lg:col-span-4" aria-label="Nearby openings and this week">
              <NearbyOpenings />
              <ThisWeekCard entries={data.hourEntries} trackerRows={trackerRows} trackerLoading={trackerLoading} />
            </aside>
          </div>
          {/* Secondary cards sit below the fold, quieter. */}
          {settled && (
            <section aria-label="More" className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-6 border-t border-border pt-6 md:grid-cols-2">
              <BenchmarkCard totalHours={data.totalHours} />
              <JournalQuickCard />
            </section>
          )}
        </>
      )}

      <ImportPrompt
        eligible={noHours && savedCount > 0 && !setup.visible && !!profile}
        savedCount={savedCount}
        onImport={() => openImport("dashboard_popup")}
      />
      <HeardAboutPopup quiet={loaded && prompt === null && !importOpen} setupVisible={setup.visible} setupAsksHeard={setup.visible && setup.questions.heard} />
      <HoursImportDialog open={importOpen} onOpenChange={setImportOpen} source={importSource} onImported={data.refresh} />

      {loaded && settled && <FeedbackCard hasActivity={data.totalHours > 0} />}

      {/* Upsell stays below everything, as one quiet line. */}
      {!data.loading && signedIn && !isPremium && settled && (
        <p className="mt-10 text-meta text-muted-foreground">
          {usesAmcas(path) ? "Premium adds three writing tools, including an AMCAS experience writer." : "Premium adds three writing tools, including an experience writer."} Searching and logging hours stay free.{" "}
          <Link to="/premium" className="link">
            See what's included
          </Link>
        </p>
      )}
    </PageShell>
  );
};

export default Dashboard;
