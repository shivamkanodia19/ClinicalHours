import { useMemo, useState } from "react";
import { PageShell } from "@/components/layout/PageShell";
import { RevealGroup, RevealItem } from "@/components/layout/Reveal";
import { SEO } from "@/components/SEO";
import HeroBanner from "@/components/HeroBanner";
import OpportunityDialog from "@/components/OpportunityDialog";
import { useAuth } from "@/hooks/useAuth";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { useDashboardData } from "@/components/dashboard/useDashboardData";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { NextStepCard } from "@/components/dashboard/NextStepCard";
import { HoursProgressCard } from "@/components/dashboard/HoursProgressCard";
import { ThisWeekCard } from "@/components/dashboard/ThisWeekCard";
import { SavedKanban } from "@/components/dashboard/SavedKanban";
import { ReflectionsCard } from "@/components/dashboard/ReflectionsCard";
import { RecommendedStrip } from "@/components/dashboard/RecommendedStrip";
import { ApplicationsCard } from "@/components/dashboard/ApplicationsCard";
import type { Opportunity } from "@/components/dashboard/types";

const APP_FLOW_STATUSES = new Set(["Applied", "Waiting", "Interview", "Saved", "Researching"]);

const Dashboard = () => {
  const { user, isGuest } = useAuth();
  const { isPremium } = usePremiumStatus();
  const data = useDashboardData();

  const [dialogOpp, setDialogOpp] = useState<Opportunity | null>(null);
  const [dialogTab, setDialogTab] = useState("overview");
  const [dialogOpen, setDialogOpen] = useState(false);

  const firstName = useMemo(() => {
    if (isGuest || !user) return undefined;
    const full = (user.user_metadata?.full_name || user.user_metadata?.name || "") as string;
    if (full.trim()) return full.trim().split(/\s+/)[0];
    return undefined;
  }, [user, isGuest]);

  const savedIds = useMemo(() => new Set(data.opportunities.map((o) => o.opportunityId)), [data.opportunities]);

  const openOpportunity = (opp: Opportunity) => {
    setDialogTab(APP_FLOW_STATUSES.has(opp.status) ? "checklist" : "overview");
    setDialogOpp(opp);
    setDialogOpen(true);
  };

  const signedIn = data.signedIn;

  return (
    <PageShell>
      <SEO title="Dashboard" description="Your clinical hours, saved opportunities and reflections in one place." path="/dashboard" noindex />

      <div className="space-y-6">
        <HeroBanner
          firstName={firstName}
          isGuest={isGuest || !user}
          totalHours={data.totalHours}
          savedCount={data.opportunities.length}
        />

        {!data.loading && (
          <NextStepCard
            isGuest={!signedIn}
            hasLocation={data.profile.hasLocation}
            savedCount={data.opportunities.length}
            totalHours={data.totalHours}
            reflectionCount={data.reflections.length}
            isPremium={isPremium}
            onDismiss={signedIn && !data.profile.dashboardTutorialComplete ? () => void data.markTutorialComplete() : undefined}
          />
        )}

        {data.loading ? (
          <DashboardSkeleton />
        ) : (
          <RevealGroup immediate className="grid gap-4 md:grid-cols-2 lg:grid-cols-12" gap={0.05}>
            <RevealItem className="md:col-span-2 lg:col-span-7">
              <HoursProgressCard totalHours={data.totalHours} entries={data.hourEntries} className="h-full" />
            </RevealItem>
            <RevealItem className="md:col-span-2 lg:col-span-5">
              <ThisWeekCard entries={data.hourEntries} opportunities={data.opportunities} className="h-full" />
            </RevealItem>

            {signedIn && (
              <RevealItem className="md:col-span-2 lg:col-span-12">
                <SavedKanban
                  opportunities={data.opportunities}
                  onOpen={openOpportunity}
                  onStatusChange={data.updateStatus}
                  onRemove={data.removeSaved}
                />
              </RevealItem>
            )}

            <RevealItem className={signedIn ? "lg:col-span-4" : "lg:col-span-6"}>
              <ReflectionsCard
                reflections={data.reflections}
                onDelete={signedIn ? data.deleteReflection : undefined}
                className="h-full"
              />
            </RevealItem>
            <RevealItem className={signedIn ? "lg:col-span-5" : "lg:col-span-6"}>
              <RecommendedStrip
                savedOpportunityIds={savedIds}
                onSave={signedIn ? data.saveOpportunity : undefined}
                className="h-full"
              />
            </RevealItem>
            {signedIn && (
              <RevealItem className="md:col-span-2 lg:col-span-3">
                <ApplicationsCard applications={data.applications} className="h-full" />
              </RevealItem>
            )}
          </RevealGroup>
        )}
      </div>

      <OpportunityDialog
        opportunity={dialogOpp}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultTab={dialogTab}
        onDataChanged={data.refresh}
      />
    </PageShell>
  );
};

export default Dashboard;
