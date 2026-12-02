import { useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Building2, Database, Mail } from "lucide-react";
import { SEO } from "@/components/SEO";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TabErrorBoundary } from "@/components/admin/TabErrorBoundary";
import AdminHospitalsTab from "@/components/admin/AdminHospitalsTab";
import AdminToolsTab from "@/components/admin/AdminToolsTab";
import AdminEmailTab from "@/components/admin/AdminEmailTab";

/**
 * /admin/ops: the operational tools still needed to run the student side.
 * - Hospitals: pending partner approvals, hospital accounts and pages.
 * - Opportunity data: CSV import, data quality, duplicates, logos, mass email.
 * Student analytics live at /analytics.
 */
export default function AdminDashboard() {
  const [pendingCount, setPendingCount] = useState(0);

  return (
    <PageShell footer={false} background="plain">
      <SEO title="Ops tools" noindex />
      <PageHeader
        eyebrow="Admin"
        title="Ops tools"
        description="Partner approvals and opportunity data maintenance."
        actions={
          <Button asChild size="sm" className="gap-1.5">
            <Link to="/analytics">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              Student analytics
            </Link>
          </Button>
        }
      />

      <Tabs defaultValue="hospitals" className="space-y-6 pb-12">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="hospitals" className="gap-1.5">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Hospitals &amp; approvals
            {pendingCount > 0 && (
              <Badge variant="warning" className="ml-1 px-1.5 py-0 text-[11px] tabular-nums">
                {pendingCount}
                <span className="sr-only"> pending</span>
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="data" className="gap-1.5">
            <Database className="h-4 w-4" aria-hidden="true" />
            Opportunity data
          </TabsTrigger>
          <TabsTrigger value="email" className="gap-1.5">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Email
          </TabsTrigger>
        </TabsList>

        {/* forceMount keeps the hospitals tab mounted so the pending badge stays current */}
        <TabsContent value="hospitals" forceMount className="data-[state=inactive]:hidden">
          <TabErrorBoundary tabName="Hospitals">
            <AdminHospitalsTab onPendingCountChange={setPendingCount} />
          </TabErrorBoundary>
        </TabsContent>

        <TabsContent value="data">
          <TabErrorBoundary tabName="Opportunity data">
            <AdminToolsTab />
          </TabErrorBoundary>
        </TabsContent>

        <TabsContent value="email">
          <TabErrorBoundary tabName="Email">
            <AdminEmailTab />
          </TabErrorBoundary>
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
