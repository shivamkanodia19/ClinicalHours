import { useEffect, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHospitalAccount } from "@/hooks/useHospitalAccount";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { usePremiumStatus } from "@/hooks/usePremiumStatus";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageSkeleton } from "@/components/layout/Skeletons";
import { SEO } from "@/components/SEO";
import { HoursCsvDownload } from "@/components/settings/HoursCsvDownload";
import { ChangePassword } from "@/components/settings/ChangePassword";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trackFeature, trackLogout } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SummaryList } from "@/components/layout/SummaryList";
import { tagBase } from "@/components/dashboard/types";
import { cn } from "@/lib/utils";
import { useProductTour } from "@/components/tour/useProductTour";
import { tourStorageKey } from "@/components/tour/tourLogic";
import { clearDismissedTips, writeKey } from "@/lib/deviceKeys";
import { FeedbackDialog } from "@/components/feedback/FeedbackDialog";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, ExternalLink, LogOut, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { logger } from "@/lib/logger";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { EmailPreferences } from "@/components/profile/EmailPreferences";
import { SUPPORT_EMAIL } from "@/lib/site";

const Settings = () => {
  const { startTour } = useProductTour();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, isReady, signOut, isGuest } = useAuth();
  const { isHospital, hospitalAccount, isLoading: hospitalLoading } = useHospitalAccount();
  const { member: hospitalMember, loading: memberLoading } = useHospitalMember();
  const { isPremium, premiumExpiresAt } = usePremiumStatus();
  const { profile: studentProfile, update: updateProfile } = useStudentProfile();

  // Tabs (deep-linkable via ?tab=profile|notifications|account; the old "academic" tab is now part of profile)
  const TAB_KEYS = ["profile", "notifications", "account"] as const;
  const initialTab = new URLSearchParams(location.search).get("tab");
  const [tab, setTab] = useState<string>(
    initialTab && (TAB_KEYS as readonly string[]).includes(initialTab) ? initialTab : "profile",
  );

  // Delete account modal
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  // Cancel subscription modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    if (!user || isGuest) {
      // Keep ?tab=... so the same tab opens after sign-in.
      navigate(`/auth?redirect=${encodeURIComponent(location.pathname + location.search)}`);
    }
  }, [user, isReady, isGuest, navigate, location.pathname, location.search]);

  const handleSignOut = async () => {
    trackLogout();
    await signOut();
    navigate("/");
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== "DELETE") return;
    setDeleting(true);
    try {
      // List the resumes first, while the account still exists. Nothing is removed until the delete succeeds,
      // so a failed delete never leaves an account with missing files.
      let resumePaths: string[] = [];
      if (user?.id) {
        try {
          const { data: files } = await supabase.storage.from("resumes").list(user.id, { limit: 100 });
          resumePaths = (files ?? []).map((f) => `${user.id}/${f.name}`);
        } catch (listError) {
          logger.error("Resume listing before account deletion failed", listError);
        }
      }

      const { error } = await supabase.rpc("delete_user_account");
      if (error) throw error;

      // The database function cannot delete storage objects, and the Privacy page promises uploaded files go with
      // the account. Best effort, using the session that is still valid until sign-out. A failure here is only logged.
      if (resumePaths.length) {
        try {
          const { error: removeError } = await supabase.storage.from("resumes").remove(resumePaths);
          if (removeError) throw removeError;
        } catch (cleanupError) {
          logger.error("Resume cleanup after account deletion failed", cleanupError);
        }
      }

      toast.success("Account deleted successfully.");
      await signOut();
      navigate("/");
    } catch (error: unknown) {
      logger.error("Error deleting account", error);
      toast.error(
        `Failed to delete account. Please contact support at ${SUPPORT_EMAIL}.`
      );
    } finally {
      setDeleting(false);
      setDeleteModalOpen(false);
      setDeleteConfirmText("");
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    try {
      const { error } = await supabase.functions.invoke("cancel-subscription");
      if (error) throw error;
      toast.success("Subscription cancelled. You'll retain access until the end of your billing period.");
      setCancelModalOpen(false);
    } catch (error: unknown) {
      logger.error("Error cancelling subscription", error);
      toast.error("Failed to cancel subscription. Please contact support.");
    } finally {
      setCancelling(false);
    }
  };

  // Students only wait for the membership lookup; the hospital account row matters only to hospital users.
  if (authLoading || !isReady || (user && (memberLoading || (hospitalMember && hospitalLoading)))) {
    return <PageSkeleton variant="list" />;
  }

  // Hospital profile view
  const isHospitalUser = !!hospitalMember;
  if (isHospitalUser && hospitalMember) {
    const statusLabels: Record<string, string> = {
      approved: "Approved",
      pending: "Waiting for review",
      rejected: "Not approved",
    };
    const statusColors: Record<string, string> = {
      approved: "bg-success-soft text-success",
      pending: "bg-warning-soft text-warning",
      rejected: "bg-destructive-soft text-destructive",
    };
    const roleLabels: Record<string, string> = {
      owner: "Owner",
      admin: "Admin",
      viewer: "Viewer",
    };
    return (
      <PageShell>
        <SEO title="Settings" path="/settings" noindex />
        <div className="max-w-3xl space-y-12">
          <PageHeader title="Settings" description="Your hospital account details. Email us if anything here is wrong." />
          <section>
            <header className="mb-4">
              <h2 className="font-sans text-h3 font-semibold text-foreground">Hospital details</h2>
              <p className="mt-1 text-ui text-muted-foreground">
                {hospitalAccount
                  ? "What we have on file for your hospital account."
                  : `You have ${(roleLabels[hospitalMember.role] ?? hospitalMember.role).toLowerCase()} access to this hospital.`}
              </p>
            </header>
            <SummaryList
              items={[
                ...(hospitalAccount
                  ? [
                      {
                        label: "Account status",
                        value: (
                          <span className={cn(tagBase, statusColors[hospitalAccount.account_status] ?? "bg-muted text-foreground")}>
                            {statusLabels[hospitalAccount.account_status] ?? hospitalAccount.account_status}
                          </span>
                        ),
                      },
                      { label: "Hospital name", value: hospitalAccount.hospital_name || hospitalMember.hospitalName || "—" },
                      { label: "Contact email", value: hospitalAccount.contact_email || "—" },
                      ...(hospitalAccount.contact_phone ? [{ label: "Contact phone", value: hospitalAccount.contact_phone }] : []),
                      ...(hospitalAccount.website
                        ? [
                            {
                              label: "Website",
                              value: (
                                <a
                                  href={hospitalAccount.website.startsWith("http") ? hospitalAccount.website : `https://${hospitalAccount.website}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="link inline-flex items-center gap-1"
                                >
                                  {hospitalAccount.website}
                                  <ExternalLink className="h-3 w-3" aria-hidden />
                                </a>
                              ),
                            },
                          ]
                        : []),
                      ...(hospitalAccount.address ? [{ label: "Address", value: hospitalAccount.address }] : []),
                      ...(hospitalAccount.description ? [{ label: "Description", value: hospitalAccount.description }] : []),
                    ]
                  : [{ label: "Hospital name", value: hospitalMember.hospitalName || "—" }]),
              ]}
            />
            <div className="mt-6">
              <Button variant="outline" asChild>
                <Link to="/hospital-dashboard">Go to the hospital dashboard</Link>
              </Button>
            </div>
          </section>

          <section className="border-t border-border pt-6">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-sans text-h4 font-semibold text-foreground">Sign out</h2>
                <p className="text-ui text-muted-foreground">Sign out of ClinicalHours on this device.</p>
              </div>
              <Button type="button" variant="outline" onClick={handleSignOut} className="w-full sm:w-auto">
                <LogOut className="mr-2 h-4 w-4" aria-hidden />
                Sign out
              </Button>
            </div>
          </section>
        </div>
      </PageShell>
    );
  }

  const tabTriggers: { value: string; label: string }[] = [
    { value: "profile", label: "Profile" },
    { value: "notifications", label: "Emails" },
    { value: "account", label: "Plan and account" },
  ];

  return (
    <PageShell>
      <SEO title="Settings" path="/settings" noindex />
      <div className="max-w-5xl">
        <PageHeader
          title="Settings"
          description="Your profile, emails and plan."
          actions={
            <Button type="button" variant="link" className="h-auto p-0" onClick={() => void startTour("settings")}>
              Replay the site tour
            </Button>
          }
        />

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            const params = new URLSearchParams(location.search);
            params.set("tab", v);
            navigate({ search: params.toString() }, { replace: true });
          }}
          orientation="vertical"
          className="grid gap-6 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-10"
        >
          <TabsList className="flex h-auto w-full justify-start gap-4 overflow-x-auto scrollbar-none md:sticky md:top-[calc(var(--nav-height)+1.5rem)] md:flex-col md:items-stretch md:gap-0 md:self-start md:border-b-0 md:border-l">
            {tabTriggers.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="shrink-0 justify-start py-2 md:-ml-px md:mb-0 md:border-b-0 md:border-l-2 md:px-4 md:data-[state=active]:border-primary"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="min-w-0">
            {/* ─── Profile ─── */}
            <TabsContent value="profile" className="mt-0">
              <p className="mb-1 text-meta text-muted-foreground">Signed in as {user?.email}</p>
              <ProfileEditor />
            </TabsContent>

            {/* ─── Notifications ─── */}
            <TabsContent value="notifications" className="mt-0">
              <section>
                <header className="mb-4">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Emails</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Pick what we email you about. Changes save right away.</p>
                </header>
                <EmailPreferences email={user?.email ?? ""} userId={user?.id ?? ""} fullName={studentProfile?.full_name ?? ""} />
              </section>
            </TabsContent>

            {/* ─── Account ─── */}
            <TabsContent value="account" className="mt-0 space-y-6">
              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Plan</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Searching, saving places and logging hours are free and stay free.</p>
                </header>
                <div>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      {isPremium ? (
                        <p className="font-medium text-foreground">
                          Premium <span className={cn(tagBase, "ml-1 bg-premium-soft text-premium")}>Active</span>
                        </p>
                      ) : (
                        <p className="font-medium text-foreground">Free</p>
                      )}
                      {isPremium && premiumExpiresAt && (
                        <p className="mt-0.5 text-meta text-muted-foreground">
                          Access until {new Date(premiumExpiresAt).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                    {isPremium ? (
                      <Button variant="outline" size="sm" onClick={() => setCancelModalOpen(true)}>
                        Cancel subscription
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/premium">See what Premium adds</Link>
                      </Button>
                    )}
                  </div>
                </div>
              </section>

              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Help</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Come back to anything you skipped.</p>
                </header>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => void startTour("settings")}>
                    Replay the tour
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => navigate("/dashboard?setup=1")}>
                    Set up your profile
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      clearDismissedTips(user?.id);
                      if (user?.id) writeKey(tourStorageKey(user.id, false), null);
                      toast.success("Dismissed tips will show again on your dashboard.");
                    }}
                  >
                    Show dismissed tips again
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setFeedbackOpen(true)}>
                    Send feedback
                  </Button>
                  <Button type="button" variant="outline" size="sm" asChild>
                    <Link to="/contact">Contact us</Link>
                  </Button>
                  <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
                </div>
              </section>

              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Password</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Change your password. If you signed up with Google, this adds a password you can also sign in with.</p>
                </header>
                <ChangePassword />
              </section>

              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Sign out</h2>
                </header>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-ui text-muted-foreground">Sign out of ClinicalHours on this device.</p>
                  <Button type="button" variant="outline" size="sm" onClick={handleSignOut}>
                    <LogOut className="mr-2 h-3.5 w-3.5" aria-hidden /> Sign out
                  </Button>
                </div>
              </section>

              <section className="border-t border-border pt-8">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Delete your account</h2>
                  <p className="mt-1 text-ui text-muted-foreground">This deletes your account, saved places, logged hours and applications. It can't be undone.</p>
                </header>
                <div>
                  <Button type="button" variant="outline" size="sm" className="text-destructive" onClick={() => setDeleteModalOpen(true)}>
                    <Trash2 className="mr-2 h-3.5 w-3.5" aria-hidden /> Delete account
                  </Button>
                </div>
              </section>
            </TabsContent>
          </div>
        </Tabs>
      </div>

      {/* Delete Account Modal */}
      <Dialog
        open={deleteModalOpen}
        onOpenChange={(open) => {
          setDeleteModalOpen(open);
          if (!open) setDeleteConfirmText("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This is permanent. Your saved opportunities, logged hours, reflections and application history will be deleted.
            </DialogDescription>
          </DialogHeader>
          <HoursCsvDownload />
          <div className="space-y-3 py-2">
            <Label htmlFor="delete-confirm" className="text-ui font-normal text-foreground">
              Type <span className="font-mono font-semibold text-foreground">DELETE</span> to confirm.
            </Label>
            <Input
              id="delete-confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="font-mono"
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteAccount} disabled={deleteConfirmText !== "DELETE" || deleting}>
              {deleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Deleting…
                </>
              ) : (
                "Delete my account"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Subscription Modal */}
      <Dialog open={cancelModalOpen} onOpenChange={setCancelModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel subscription?</DialogTitle>
            <DialogDescription>You'll keep Premium until the end of your billing period, then move to the free plan.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelModalOpen(false)} disabled={cancelling}>
              Keep Premium
            </Button>
            <Button variant="destructive" onClick={handleCancelSubscription} disabled={cancelling}>
              {cancelling ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Cancelling…
                </>
              ) : (
                "Yes, cancel"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
};

export default Settings;
