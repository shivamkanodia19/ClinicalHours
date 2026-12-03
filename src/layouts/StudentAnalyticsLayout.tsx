import { Link, NavLink, Outlet } from "react-router-dom";
import { ArrowLeft, BarChart3, LayoutDashboard, Sprout, Mail, Megaphone, MessageSquare, Repeat, Search, Users, Wrench } from "lucide-react";
import { SEO } from "@/components/SEO";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { AnalyticsRangeProvider } from "@/lib/analytics/range";
import { CHART_TOKENS } from "@/components/analytics/chartTheme";
import { DataHealthStrip } from "@/components/analytics/DataHealthStrip";

/**
 * Student analytics hub (admin only). Routes are defined in App.tsx:
 *   /analytics            Overview
 *   /analytics/growth       Signups, activation, feature usage, listing health
 *   /analytics/acquisition  Acquisition & funnel
 *   /analytics/content      Content & search
 *   /analytics/students     Students (+ /:id detail)
 *   /analytics/retention    Retention
 *   /analytics/email        Mass email composer + history
 * Legacy /analytics/reports, /events and /cohorts redirect to the above.
 */
const NAV = [
  { to: "/analytics", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/analytics/growth", label: "Growth & usage", icon: Sprout },
  { to: "/analytics/acquisition", label: "Acquisition", icon: Megaphone },
  { to: "/analytics/content", label: "Content & search", icon: Search },
  { to: "/analytics/students", label: "Students", icon: Users },
  { to: "/analytics/retention", label: "Retention", icon: Repeat },
  { to: "/analytics/email", label: "Email", icon: Mail },
  { to: "/analytics/feedback", label: "Feedback", icon: MessageSquare },
];

export default function StudentAnalyticsLayout() {
  const { user } = useAuth();

  return (
    <AnalyticsRangeProvider>
      <TooltipProvider delayDuration={150}>
        <SEO title="Student analytics" noindex />
        <div className="flex min-h-dvh bg-background text-foreground" style={CHART_TOKENS}>
          {/* Sidebar (md+) */}
          <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-[hsl(var(--sidebar-background))] md:flex">
            <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-brand-soft">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 leading-tight">
                <p className="text-sm font-semibold text-foreground">Student analytics</p>
                <p className="text-[11px] text-muted-foreground">ClinicalHours admin</p>
              </div>
            </div>
            <nav aria-label="Analytics sections" className="flex-1 space-y-0.5 p-2">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-2.5 rounded-[0.625rem] px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "bg-surface-overlay font-medium text-foreground"
                        : "text-muted-foreground hover:bg-surface-raised hover:text-foreground",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-brand-soft")} aria-hidden="true" />
                      {label}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="space-y-0.5 border-t border-border p-2">
              <Link
                to="/admin/ops"
                className="flex items-center gap-2.5 rounded-[0.625rem] px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
                Ops tools
              </Link>
              <Link
                to="/"
                className="flex items-center gap-2.5 rounded-[0.625rem] px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to site
              </Link>
              {user?.email && <p className="truncate px-3 pt-2 text-[11px] text-muted-foreground">{user.email}</p>}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            {/* Mobile top bar */}
            <header className="glass sticky top-0 z-20 border-b border-border md:hidden">
              <div className="flex h-12 items-center justify-between px-4">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <BarChart3 className="h-4 w-4 text-brand-soft" aria-hidden="true" />
                  Student analytics
                </p>
                <Link to="/admin/ops" className="text-xs text-muted-foreground hover:text-foreground">
                  Ops tools
                </Link>
              </div>
              <nav aria-label="Analytics sections" className="scrollbar-none flex gap-1 overflow-x-auto px-3 pb-2">
                {NAV.map(({ to, label, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      cn(
                        "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
                        isActive
                          ? "border-primary/30 bg-primary/10 text-brand-soft"
                          : "border-border text-muted-foreground hover:text-foreground",
                      )
                    }
                  >
                    {label}
                  </NavLink>
                ))}
              </nav>
            </header>

            <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:py-8">
              <DataHealthStrip />
              <Outlet />
            </main>
          </div>
        </div>
      </TooltipProvider>
    </AnalyticsRangeProvider>
  );
}
