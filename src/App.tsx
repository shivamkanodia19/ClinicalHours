import { lazy, Suspense } from "react";
import type React from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { HelmetProvider } from "react-helmet-async";
import ErrorBoundary from "./components/ErrorBoundary";
import ScrollToTop from "./components/ScrollToTop";
import PageViewTracker from "./components/PageViewTracker";
import { StudentOnlyRoute } from "./components/StudentOnlyRoute";
import { HospitalOnlyRoute } from "./components/HospitalOnlyRoute";
import { AdminOnlyRoute } from "./components/AdminOnlyRoute";
import { useAppKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { AuthProvider } from "./hooks/useAuth";
import { PendingSaveRunner } from "./components/opportunities/PendingSaveRunner";
import { PendingIntentRunner } from "./components/opportunities/PendingIntentRunner";
import { PageSkeleton } from "./components/layout/Skeletons";

const CHUNK_RELOAD_KEY = "chunk_reload";

const safeSession = {
  /** False when the browser blocks sessionStorage: then the one-time reload guard cannot work, so we never auto-reload. */
  available(): boolean {
    try {
      sessionStorage.setItem("__ch_probe", "1");
      sessionStorage.removeItem("__ch_probe");
      return true;
    } catch {
      return false;
    }
  },
  get(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* storage unavailable (private mode) */
    }
  },
  remove(key: string) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  },
};

// Retry wrapper for lazy imports — handles chunk-loading failures after deploys.
// On failure: reload once (flag in sessionStorage). On any successful chunk load the flag is
// cleared, so a later deploy in the same session can trigger another one-time reload.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lazy() needs a props-agnostic component type
function lazyRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(() =>
    factory().then(
      (mod) => {
        safeSession.remove(CHUNK_RELOAD_KEY);
        return mod;
      },
      (err) => {
        if (safeSession.available() && !safeSession.get(CHUNK_RELOAD_KEY)) {
          safeSession.set(CHUNK_RELOAD_KEY, "1");
          window.location.reload();
          return new Promise<{ default: T }>(() => {}); // never resolves — page is reloading
        }
        safeSession.remove(CHUNK_RELOAD_KEY);
        throw err; // let ErrorBoundary handle it
      },
    ),
  );
}

const Home = lazyRetry(() => import("./pages/Home"));
const Enterprise = lazyRetry(() => import("./pages/Enterprise"));
const Opportunities = lazyRetry(() => import("./pages/Opportunities"));
const OpportunityDetail = lazyRetry(() => import("./pages/OpportunityDetail"));
const Projects = lazyRetry(() => import("./pages/Projects"));
const Contact = lazyRetry(() => import("./pages/Contact"));
const Auth = lazyRetry(() => import("./pages/Auth"));
const Settings = lazyRetry(() => import("./pages/Settings"));
// Dev only: sample-data previews. The condition is replaced by `false` in a production build, so the chunk is not emitted.
const SavedChangesPreview = import.meta.env.DEV ? lazyRetry(() => import("./pages/dev/SavedChangesPreview")) : null;
const Dashboard = lazyRetry(() => import("./pages/Dashboard"));
const MapView = lazyRetry(() => import("./pages/MapView"));
const Terms = lazyRetry(() => import("./pages/Terms"));
const Privacy = lazyRetry(() => import("./pages/Privacy"));
const Connect = lazyRetry(() => import("./pages/Connect"));
const Widget = lazyRetry(() => import("./pages/Widget"));
const CheckEmail = lazyRetry(() => import("./pages/CheckEmail"));
const VerifyEmail = lazyRetry(() => import("./pages/VerifyEmail"));
const ResetPassword = lazyRetry(() => import("./pages/ResetPassword"));
const AdminDashboard = lazyRetry(() => import("./pages/AdminDashboard"));
const StudentAnalyticsLayout = lazyRetry(() => import("./layouts/StudentAnalyticsLayout"));
const AnalyticsOverviewPage = lazyRetry(() => import("./pages/analytics/OverviewPage"));
const AnalyticsStudentsPage = lazyRetry(() => import("./pages/analytics/StudentsPage"));
const AnalyticsStudentDetailPage = lazyRetry(() => import("./pages/analytics/StudentProfilePage"));
const AnalyticsAcquisitionPage = lazyRetry(() => import("./pages/analytics/AcquisitionPage"));
const AnalyticsContentPage = lazyRetry(() => import("./pages/analytics/ContentPage"));
const AnalyticsRetentionPage = lazyRetry(() => import("./pages/analytics/RetentionPage"));
const AnalyticsGrowthPage = lazyRetry(() => import("./pages/analytics/GrowthPage"));
const HospitalAdmin = lazyRetry(() => import("./pages/HospitalAdmin"));
const Journal = lazyRetry(() => import("./pages/Journal"));
const Tracker = lazyRetry(() => import("./pages/Tracker"));
const ApplicationKit = lazyRetry(() => import("./pages/ApplicationKit"));
const Unsubscribe = lazyRetry(() => import("./pages/Unsubscribe"));
const AnalyticsEmailPage = lazyRetry(() => import("./pages/analytics/EmailPage"));
const AnalyticsFeedbackPage = lazyRetry(() => import("./pages/analytics/FeedbackPage"));
const PendingApproval = lazyRetry(() => import("./pages/PendingApproval"));
const NotFound = lazyRetry(() => import("./pages/NotFound"));
const GoogleAuthCallback = lazyRetry(() => import("./pages/GoogleAuthCallback"));

// Hospital admin dashboard (position system)
const HospitalDashboardLayout = lazyRetry(() => import("./layouts/HospitalDashboardLayout"));
const PositionForm = lazyRetry(() => import("./components/hospital/PositionForm"));
const CopyPositionForm = lazyRetry(() => import("./components/hospital/CopyPositionForm"));
const PositionDetail = lazyRetry(() => import("./components/hospital/PositionDetail"));
const ApplicantProfilePage = lazyRetry(() => import("./components/hospital/ApplicantProfilePage"));
const ApplicantPersonPage = lazyRetry(() => import("./components/hospital/ApplicantPersonPage"));
const HospitalSettingsPage = lazyRetry(() => import("./components/hospital/HospitalSettings"));
const PositionsHub = lazyRetry(() => import("./components/hospital/PositionsHub"));
const ApplicationsHub = lazyRetry(() => import("./components/hospital/ApplicationsHub"));
const InterviewsPage = lazyRetry(() => import("./components/hospital/InterviewsPage"));
const EmailPage = lazyRetry(() => import("./components/hospital/EmailPage"));
const EmailCommunication = lazyRetry(() => import("./components/clinic-dashboard/email-communication/EmailCommunication"));
const ActivityPage = lazyRetry(() => import("./components/hospital/ActivityPage"));
const VolunteerManagement = lazyRetry(() => import("./components/clinic-dashboard/volunteer-management/VolunteerManagement"));
const WaitlistModule = lazyRetry(() => import("./components/clinic-dashboard/waitlist/WaitlistModule"));
// Volunteer Tracker is now a sub-tab inside the Team (VolunteerManagement) page.
// Legacy /volunteer-tracker routes redirect to /team?tab=tracker.
const WaitlistPage = lazyRetry(() => import("./components/waitlist/WaitlistPage"));
const ClinicOnboard = lazyRetry(() => import("./pages/ClinicOnboard"));
const HospitalDashboardRedirect = lazyRetry(() => import("./components/HospitalDashboardRedirect"));

// Premium feature pages
const Premium = lazyRetry(() => import("./pages/Premium"));
const PremiumPurchase = lazyRetry(() => import("./pages/PremiumPurchase"));
const HourTracker = lazyRetry(() => import("./pages/HourTracker"));
const CompetencyMapper = lazyRetry(() => import("./pages/CompetencyMapper"));
const AMCASGenerator = lazyRetry(() => import("./pages/AMCASGenerator"));
const SecondaryEngine = lazyRetry(() => import("./pages/SecondaryEngine"));
const CostSimulator = lazyRetry(() => import("./pages/CostSimulator"));

// Public tools / content / programmatic SEO pages (filled in by feature agents)
const Tools = lazyRetry(() => import("./pages/Tools"));
const ClinicalHoursTrackerLanding = lazyRetry(() => import("./pages/ClinicalHoursTrackerLanding"));
const GuidesIndex = lazyRetry(() => import("./pages/GuidesIndex"));
const Guide = lazyRetry(() => import("./pages/Guide"));
const StateHub = lazyRetry(() => import("./pages/StateHub"));
const CityHub = lazyRetry(() => import("./pages/CityHub"));
const DataPage = lazyRetry(() => import("./pages/DataPage"));
const VolunteerOpenings = lazyRetry(() => import("./pages/VolunteerOpenings"));

// Route-level loading fallback: a skeleton of the page frame (no spinner, no layout jump)
const PageLoader = () => <PageSkeleton />;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

// Run keyboard shortcuts within Router context so useNavigate works correctly
function KeyboardShortcuts() {
  useAppKeyboardShortcuts();
  return null;
}

function ApplyRedirect() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={slug ? `/opportunities/${slug}` : "/opportunities"} replace />;
}

/** The old read-only workspace page was merged into the student profile page. */
function StudentViewRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={id ? `/analytics/students/${id}` : "/analytics/students"} replace />;
}

/** /explore is an alias for /opportunities; keep the query string (?q=Houston) and hash. */
function ExploreRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/opportunities${search}${hash}`} replace />;
}

function AppContent() {
  return (
    <>
      <Toaster />
      <Sonner />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <KeyboardShortcuts />
        <PendingSaveRunner />
        <PendingIntentRunner />
        <ScrollToTop />
        <PageViewTracker />
        <Suspense fallback={<PageLoader />}>
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/enterprise" element={<Enterprise />} />
              {/* Public browse: anyone can view; hospital members are redirected; actions are gated in-page */}
              <Route path="/opportunities" element={<StudentOnlyRoute allowPublic><Opportunities /></StudentOnlyRoute>} />
              <Route path="/opportunities/:slug" element={<StudentOnlyRoute allowPublic><OpportunityDetail /></StudentOnlyRoute>} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/auth/google/callback" element={<GoogleAuthCallback />} />
              {SavedChangesPreview && <Route path="/dev/saved-changes-preview" element={<SavedChangesPreview />} />}
              <Route path="/settings" element={<Settings />} />
              <Route path="/profile" element={<Settings />} />
              <Route path="/dashboard" element={<StudentOnlyRoute><Dashboard /></StudentOnlyRoute>} />
              <Route path="/journal" element={<StudentOnlyRoute skeleton="list"><Journal /></StudentOnlyRoute>} />
              <Route path="/tracker" element={<StudentOnlyRoute skeleton="list"><Tracker /></StudentOnlyRoute>} />
              <Route path="/kit" element={<StudentOnlyRoute skeleton="detail"><ApplicationKit /></StudentOnlyRoute>} />
              <Route path="/my-applications" element={<Navigate to="/tracker" replace />} />
              <Route path="/applications" element={<Navigate to="/tracker" replace />} />
              <Route path="/unsubscribe" element={<Unsubscribe />} />
              <Route path="/map" element={<MapView />} />
              <Route path="/explore" element={<ExploreRedirect />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/connect" element={<Connect />} />
              <Route path="/widget" element={<Widget />} />
              <Route path="/check-email" element={<CheckEmail />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/verify" element={<VerifyEmail />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              {/* /admin opens the student analytics experience; hospital-approval ops live at /admin/ops */}
              <Route path="/admin" element={<Navigate to="/analytics" replace />} />
              <Route
                path="/admin/ops"
                element={
                  <AdminOnlyRoute>
                    <AdminDashboard />
                  </AdminOnlyRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <AdminOnlyRoute>
                    <StudentAnalyticsLayout />
                  </AdminOnlyRoute>
                }
              >
                <Route index element={<AnalyticsOverviewPage />} />
                <Route path="students" element={<AnalyticsStudentsPage />} />
                <Route path="students/:id" element={<AnalyticsStudentDetailPage />} />
                <Route path="students/:id/view" element={<StudentViewRedirect />} />
                <Route path="email" element={<AnalyticsEmailPage />} />
                <Route path="feedback" element={<AnalyticsFeedbackPage />} />
                <Route path="acquisition" element={<AnalyticsAcquisitionPage />} />
                <Route path="content" element={<AnalyticsContentPage />} />
                <Route path="retention" element={<AnalyticsRetentionPage />} />
                <Route path="growth" element={<AnalyticsGrowthPage />} />
                {/* Legacy paths */}
                <Route path="reports" element={<Navigate to="/analytics/acquisition" replace />} />
                <Route path="events" element={<Navigate to="/analytics/content" replace />} />
                <Route path="cohorts" element={<Navigate to="/analytics/retention" replace />} />
              </Route>
              {/* Student-side apply pages are retired: send people to the directory listing instead. */}
              <Route path="/opportunities/:slug/apply" element={<ApplyRedirect />} />
              <Route
                path="/opportunities/:slug/admin"
                element={
                  <HospitalOnlyRoute>
                    <HospitalAdmin />
                  </HospitalOnlyRoute>
                }
              />
              <Route
                path="/hospital-dashboard"
                element={
                  <HospitalOnlyRoute>
                    <HospitalDashboardRedirect />
                  </HospitalOnlyRoute>
                }
              >
                <Route index element={<ApplicationsHub />} />
                <Route path="positions" element={<PositionsHub />} />
                <Route path="positions/new" element={<PositionForm />} />
                <Route path="positions/copy" element={<CopyPositionForm />} />
                <Route path="positions/:positionId" element={<PositionDetail />} />
                <Route path="positions/:positionId/edit" element={<PositionForm />} />
                <Route path="applicants/:applicationId" element={<ApplicantProfilePage />} />
                <Route path="people/:studentId" element={<ApplicantPersonPage />} />
                <Route path="interviews" element={<InterviewsPage />} />
                <Route path="email" element={<EmailCommunication />} />
                <Route path="activity" element={<ActivityPage />} />
                <Route path="team" element={<VolunteerManagement />} />
                <Route path="waitlist" element={<WaitlistModule />} />
                <Route path="volunteer-tracker" element={<Navigate to="../team?tab=tracker" replace />} />
                <Route path="settings" element={<HospitalSettingsPage />} />
                <Route path="applications" element={<ApplicationsHub />} />
              </Route>
              <Route
                path="/hospital/admin"
                element={
                  <HospitalOnlyRoute>
                    <HospitalDashboardRedirect />
                  </HospitalOnlyRoute>
                }
              >
                <Route index element={<ApplicationsHub />} />
                <Route path="applications" element={<ApplicationsHub />} />
              </Route>
              <Route path="/pending-approval" element={<PendingApproval />} />
              {/* Hospital admin dashboard with sidebar layout */}
              <Route path="/hospital/:id" element={<HospitalDashboardLayout />}>
                <Route index element={<ApplicationsHub />} />
                <Route path="positions" element={<PositionsHub />} />
                <Route path="positions/new" element={<PositionForm />} />
                <Route path="positions/copy" element={<CopyPositionForm />} />
                <Route path="positions/:positionId" element={<PositionDetail />} />
                <Route path="positions/:positionId/edit" element={<PositionForm />} />
                <Route path="applicants/:applicationId" element={<ApplicantProfilePage />} />
                <Route path="people/:studentId" element={<ApplicantPersonPage />} />
                <Route path="interviews" element={<InterviewsPage />} />
                <Route path="email" element={<EmailCommunication />} />
                <Route path="activity" element={<ActivityPage />} />
                <Route path="team" element={<VolunteerManagement />} />
                <Route path="waitlist" element={<WaitlistModule />} />
                <Route path="volunteer-tracker" element={<Navigate to="../team?tab=tracker" replace />} />
                <Route path="settings" element={<HospitalSettingsPage />} />
                <Route path="applications" element={<ApplicationsHub />} />
              </Route>
              {/* Public waitlist form */}
              <Route path="/waitlist/:slug" element={<WaitlistPage />} />
              {/* Existing staff onboarding link */}
              <Route path="/clinic-onboard/:clinicId" element={<ClinicOnboard />} />
              {/* Student application form for a position */}
              <Route path="/apply/:positionId" element={<Navigate to="/opportunities" replace />} />
              {/* Premium features */}
              <Route path="/premium" element={<Premium />} />
              <Route path="/premium/purchase" element={<PremiumPurchase />} />
              <Route path="/hours" element={<HourTracker />} />
              <Route path="/competencies" element={<CompetencyMapper />} />
              <Route path="/amcas" element={<AMCASGenerator />} />
              <Route path="/secondaries" element={<SecondaryEngine />} />
              <Route path="/costs" element={<CostSimulator />} />
              {/* Tools hub + public content / programmatic SEO */}
              <Route path="/tools" element={<Tools />} />
              <Route path="/clinical-hours-tracker" element={<ClinicalHoursTrackerLanding />} />
              <Route path="/guides" element={<GuidesIndex />} />
              <Route path="/guides/:slug" element={<Guide />} />
              <Route path="/clinical-volunteering" element={<StateHub />} />
              <Route path="/clinical-volunteering/:state" element={<StateHub />} />
              <Route path="/clinical-volunteering/:state/:city" element={<CityHub />} />
              <Route path="/data" element={<DataPage />} />
              <Route path="/volunteer-openings" element={<VolunteerOpenings />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </ErrorBoundary>
        </Suspense>
      </BrowserRouter>
    </>
  );
}

const App = () => (
  <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      {/* Light by default; first visit follows the OS setting. New storage key so old forced-dark values are ignored. */}
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange storageKey="ch-theme">
        <AuthProvider>
          <ErrorBoundary>
            <AppContent />
          </ErrorBoundary>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </HelmetProvider>
);

export default App;
