import { useState, useEffect, useCallback, useMemo } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { readApplyYear, writeApplyYear } from "@/components/dashboard/goals";
import { trackLogout, trackProfileCompleted } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SummaryList } from "@/components/layout/SummaryList";
import { tagBase } from "@/components/dashboard/types";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { UserProfileBadge } from "@/components/UserProfileBadge";
import { REQUIRED_FIELDS } from "@/hooks/useProfileComplete";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Loader2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Cloud,
  CloudOff,
  Check,
  LogOut,
  Trash2,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { logger } from "@/lib/logger";
import { sanitizeErrorMessage } from "@/lib/errorUtils";
import { logProfileUpdate, logFileAccess } from "@/lib/auditLogger";
import {
  validatePhoneNumber,
  validateGPA,
  validateGraduationYear,
  validateLinkedInURL,
  sanitizeProfileData,
} from "@/lib/inputValidation";
import { useAutoSave } from "@/hooks/useAutoSave";
import { useAutoSaveProfile } from "@/hooks/useAutoSaveProfile";
import { DatalistInput } from "@/components/DatalistInput";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { US_STATES } from "@/lib/data/usStates";
import { COMMON_MAJORS } from "@/lib/data/majors";
import { COMMON_UNIVERSITIES } from "@/lib/data/universities";
import { getGraduationYears } from "@/lib/data/graduationYears";

const Settings = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, isReady, signOut, isGuest } = useAuth();
  const { isHospital, hospitalAccount, isLoading: hospitalLoading } = useHospitalAccount();
  const { member: hospitalMember, loading: memberLoading } = useHospitalMember();
  const { isPremium, premiumExpiresAt } = usePremiumStatus();
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resumeSignedUrl, setResumeSignedUrl] = useState<string | null>(null);

  // Tabs (deep-linkable via ?tab=profile|academic|notifications|account)
  const TAB_KEYS = ["profile", "academic", "notifications", "account"] as const;
  const initialTab = new URLSearchParams(location.search).get("tab");
  const [tab, setTab] = useState<string>(
    initialTab && (TAB_KEYS as readonly string[]).includes(initialTab) ? initialTab : "profile",
  );
  const [applyYear, setApplyYear] = useState<number | null>(() => readApplyYear());

  // Delete account modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  // Cancel subscription modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const [profile, setProfile] = useState({
    full_name: "",
    city: "",
    state: "",
    phone: "",
    university: "",
    major: "",
    gpa: "",
    graduation_year: "",
    clinical_hours: "",
    pre_med_track: "",
    bio: "",
    career_goals: "",
    research_experience: "",
    linkedin_url: "",
    resume_url: "",
    email_opt_in: false,
  });

  const getCompletenessInfo = () => {
    const requiredFieldKeys = REQUIRED_FIELDS.map((f) => f.key);
    const filledCount = requiredFieldKeys.filter((key) => {
      const value = profile[key as keyof typeof profile];
      return value && String(value).trim() !== "";
    }).length;

    const percentage = (filledCount / requiredFieldKeys.length) * 100;
    const missingFields = REQUIRED_FIELDS.filter((f) => {
      const value = profile[f.key as keyof typeof profile];
      return !value || String(value).trim() === "";
    });

    return { percentage, filledCount, total: requiredFieldKeys.length, missingFields };
  };

  const completeness = getCompletenessInfo();
  const isProfileComplete = completeness.percentage === 100;

  /** Fire profile_completed once per user, the first time university, grad year and state are saved. */
  const maybeTrackProfileCompleted = useCallback(
    (p: typeof profile) => {
      if (!user?.id) return;
      if (!p.university.trim() || !p.graduation_year.trim() || !p.state.trim()) return;
      const key = `ch_profile_completed_tracked:${user.id}`;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch {
        // storage blocked: may fire again next session; the server dedupes per user
      }
      const fields = (Object.keys(p) as Array<keyof typeof p>).filter((k) => {
        const v = p[k];
        return typeof v === "string" ? v.trim() !== "" : false;
      });
      trackProfileCompleted({ fields_filled: fields as string[], completeness: Math.round(completeness.percentage) });
    },
    [user?.id, completeness.percentage],
  );

  const { loadSavedData, clearSavedData } = useAutoSave(profile, "profile-form-draft", true);
  const { status: autoSaveStatus, markAsSaved } = useAutoSaveProfile(profile, {
    userId: user?.id,
    enabled: !!user?.id,
    debounceMs: 2000,
  });

  const graduationYears = useMemo(() => getGraduationYears(), []);

  const getSignedResumeUrl = useCallback(async (path: string) => {
    if (!path) return null;
    try {
      const { data, error } = await supabase.storage
        .from("resumes")
        .createSignedUrl(path, 900);
      if (error) throw error;
      logFileAccess("resume", path);
      return data?.signedUrl || null;
    } catch (error) {
      logger.error("Error getting signed URL", error);
      return null;
    }
  }, []);

  const handleResumeView = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      if (!resumeSignedUrl || !profile.resume_url) return;

      try {
        const response = await fetch(resumeSignedUrl);
        if (!response.ok) throw new Error("Failed to load resume");

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `resume_${profile.full_name || "resume"}.${profile.resume_url.split(".").pop() || "pdf"}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      } catch (error) {
        logger.error("Error viewing resume", error);
        toast.error("Unable to open resume. Try again in a moment.");
      }
    },
    [resumeSignedUrl, profile.resume_url, profile.full_name]
  );

  useEffect(() => {
    if (!isReady) return;

    if (!user || isGuest) {
      navigate(`/auth?redirect=${encodeURIComponent(location.pathname)}`);
    } else {
      loadProfile();
      const savedDraft = loadSavedData();
      if (savedDraft && Object.keys(savedDraft).length > 0) {
        if (!profile.full_name && !profile.university) {
          setProfile(savedDraft);
        }
      }
    }
  }, [user, isReady, isGuest, navigate]);

  const loadProfile = async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user?.id)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        const loaded = {
          full_name: data.full_name || "",
          city: data.city || "",
          state: data.state || "",
          phone: data.phone || "",
          university: data.university || "",
          major: data.major || "",
          gpa: data.gpa?.toString() || "",
          graduation_year: data.graduation_year?.toString() || "",
          clinical_hours: data.clinical_hours?.toString() || "",
          pre_med_track: data.pre_med_track || "",
          bio: data.bio || "",
          career_goals: data.career_goals || "",
          research_experience: data.research_experience || "",
          linkedin_url: data.linkedin_url || "",
          resume_url: data.resume_url || "",
          email_opt_in: data.email_opt_in || false,
        };
        setProfile(loaded);
        // Sync auto-save baseline to this snapshot (avoid stale markAsSaved() closure from setTimeout).
        markAsSaved(loaded);

        if (data.resume_url) {
          const signedUrl = await getSignedResumeUrl(data.resume_url);
          setResumeSignedUrl(signedUrl);
        }
      }
    } catch (error: unknown) {
      logger.error("Error loading profile", error);
      toast.error(sanitizeErrorMessage(error));
    }
  };

  const handleUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      setUploading(true);
      if (!e.target.files || e.target.files.length === 0) {
        setUploading(false);
        return;
      }

      const file = e.target.files[0];
      const MAX_FILE_SIZE = 5 * 1024 * 1024;
      if (file.size > MAX_FILE_SIZE) {
        toast.error("File size must be less than 5MB. Please choose a smaller file.");
        setUploading(false);
        return;
      }

      const allowedTypes = [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ];
      const allowedExtensions = ["pdf", "doc", "docx"];
      const fileExt = file.name.split(".").pop()?.toLowerCase();
      const fileType = file.type.toLowerCase();

      if (!fileExt || !allowedExtensions.includes(fileExt)) {
        toast.error("Invalid file type. Please upload a PDF, DOC, or DOCX file.");
        setUploading(false);
        return;
      }

      if (fileType && !allowedTypes.some((type) => fileType.includes(type.split("/")[1]))) {
        logger.warn("File MIME type doesn't match extension", { fileType, fileExt });
      }

      const filePath = `${user?.id}/${Math.random()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from("resumes").upload(filePath, file);
      if (uploadError) throw uploadError;

      setProfile({ ...profile, resume_url: filePath });
      const signedUrl = await getSignedResumeUrl(filePath);
      setResumeSignedUrl(signedUrl);
      toast.success("Resume uploaded.");
    } catch (error: unknown) {
      logger.error("Error uploading resume", error);
      toast.error(sanitizeErrorMessage(error) || "Failed to upload resume. Try again in a moment.");
    } finally {
      setUploading(false);
    }
  };

  const saveProfile = useCallback(async (): Promise<boolean> => {
    if (!user?.id) {
      toast.error("You must be signed in to update your profile");
      return false;
    }

    const phoneValidation = validatePhoneNumber(profile.phone);
    if (!phoneValidation.valid) {
      toast.error(phoneValidation.error || "Invalid phone number");
      return false;
    }

    const gpaValidation = validateGPA(profile.gpa);
    if (!gpaValidation.valid) {
      toast.error(gpaValidation.error || "Invalid GPA");
      return false;
    }

    const yearValidation = validateGraduationYear(profile.graduation_year);
    if (!yearValidation.valid) {
      toast.error(yearValidation.error || "Invalid graduation year");
      return false;
    }

    const linkedInValidation = validateLinkedInURL(profile.linkedin_url);
    if (!linkedInValidation.valid) {
      toast.error(linkedInValidation.error || "Invalid LinkedIn URL");
      return false;
    }

    try {
      const sanitizedData = sanitizeProfileData(profile);

      const { error } = await supabase.from("profiles").update({
        full_name: sanitizedData.full_name,
        city: sanitizedData.city,
        state: sanitizedData.state,
        phone: sanitizedData.phone,
        university: sanitizedData.university,
        major: sanitizedData.major,
        gpa: sanitizedData.gpa ? parseFloat(String(sanitizedData.gpa)) : null,
        graduation_year: sanitizedData.graduation_year
          ? parseInt(String(sanitizedData.graduation_year))
          : null,
        clinical_hours: sanitizedData.clinical_hours
          ? parseInt(String(sanitizedData.clinical_hours))
          : 0,
        pre_med_track: sanitizedData.pre_med_track,
        bio: sanitizedData.bio,
        career_goals: sanitizedData.career_goals,
        research_experience: sanitizedData.research_experience,
        linkedin_url: sanitizedData.linkedin_url,
        resume_url: sanitizedData.resume_url,
        email_opt_in: profile.email_opt_in,
      }).eq("id", user.id);

      if (error) throw error;

      const updatedFields = Object.keys(sanitizedData).filter(
        (key) => sanitizedData[key] !== undefined
      );
      logProfileUpdate(updatedFields);
      clearSavedData();
      markAsSaved(profile);
      maybeTrackProfileCompleted(profile);
      return true;
    } catch (error: unknown) {
      logger.error("Error updating profile", error);
      toast.error(sanitizeErrorMessage(error) || "Failed to update profile. Try again in a moment.");
      return false;
    }
  }, [user?.id, profile, markAsSaved, clearSavedData, maybeTrackProfileCompleted]);

  // Auto-save writes through useAutoSaveProfile; track completion when it lands too.
  useEffect(() => {
    if (autoSaveStatus === "saved") maybeTrackProfileCompleted(profile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSaveStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (await saveProfile()) {
        toast.success("Profile saved successfully.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfileClick = async () => {
    setLoading(true);
    try {
      if (await saveProfile()) {
        toast.success("Profile saved successfully.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    trackLogout();
    await signOut();
    navigate("/");
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== "DELETE") return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc("delete_user_account");
      if (error) throw error;

      toast.success("Account deleted successfully.");
      await signOut();
      navigate("/");
    } catch (error: unknown) {
      logger.error("Error deleting account", error);
      toast.error(
        "Failed to delete account. Please contact support at support@clinicalhours.org."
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

  const isFieldRequired = (fieldKey: string) => {
    return REQUIRED_FIELDS.some((f) => f.key === fieldKey);
  };

  const RequiredBadge = () => (
    <span className="ml-1 font-normal text-muted-foreground">(required)</span>
  );

  if (authLoading || !isReady || (user && (hospitalLoading || memberLoading))) {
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

  const autoSaveIndicator = (
    <span className="flex items-center gap-1.5 text-meta" aria-live="polite">
      {autoSaveStatus === "saving" && (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Cloud className="h-3.5 w-3.5" aria-hidden /> Saving…
        </span>
      )}
      {autoSaveStatus === "saved" && (
        <span className="flex items-center gap-1.5 text-success">
          <Check className="h-3.5 w-3.5" aria-hidden /> Saved
        </span>
      )}
      {autoSaveStatus === "unsaved" && (
        <span className="flex items-center gap-1.5 text-warning">
          <Cloud className="h-3.5 w-3.5" aria-hidden /> Unsaved changes
        </span>
      )}
      {autoSaveStatus === "error" && (
        <span className="flex items-center gap-1.5 text-destructive">
          <CloudOff className="h-3.5 w-3.5" aria-hidden /> Save failed
        </span>
      )}
      {autoSaveStatus === "idle" && (
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Check className="h-3.5 w-3.5" aria-hidden /> Auto-save on
        </span>
      )}
    </span>
  );

  const saveBar = (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-6">
      {autoSaveIndicator}
      <Button type="button" onClick={handleSaveProfileClick} disabled={loading || !user?.id} className="gap-1.5">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Save changes
      </Button>
    </div>
  );

  const applyYearOptions = (() => {
    const y = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, i) => y + i);
  })();

  const tabTriggers: { value: string; label: string }[] = [
    { value: "profile", label: "Profile" },
    { value: "academic", label: "School" },
    { value: "notifications", label: "Emails" },
    { value: "account", label: "Plan and account" },
  ];

  return (
    <PageShell>
      <SEO title="Settings" path="/settings" noindex />
      <div className="max-w-5xl">
        <PageHeader title="Settings" description="Your profile, school details, emails and plan." />

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            const params = new URLSearchParams(location.search);
            params.set("tab", v);
            navigate({ search: params.toString() }, { replace: true });
          }}
          orientation="vertical"
          className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-12"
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
            <TabsContent value="profile" className="mt-0 space-y-6">
              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Profile</h2>
                  <p className="mt-1 text-ui text-muted-foreground">How you appear to other students in reviews and Q&amp;A.</p>
                </header>
                <div className="space-y-6">
                  <div className={isProfileComplete ? "inset-text" : "callout-info"}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <p className="flex items-center gap-2 text-ui font-semibold text-foreground">
                        {isProfileComplete ? (
                          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-info" aria-hidden />
                        )}
                        {isProfileComplete ? "Your profile is complete" : "A few details are missing"}
                      </p>
                      <span className="text-meta tabular-nums text-muted-foreground">
                        {completeness.filledCount} of {completeness.total} required
                      </span>
                    </div>
                    <Progress value={completeness.percentage} />
                    <p className="mt-2 text-meta text-muted-foreground">
                      {isProfileComplete
                        ? "You can leave reviews and answer questions from other students."
                        : `You need these to leave reviews or answer questions: ${completeness.missingFields.map((f) => f.label).join(", ")}.`}
                    </p>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" value={user?.email || ""} disabled className="cursor-not-allowed text-muted-foreground" />
                      <p className="text-meta text-muted-foreground">This is the email you sign in with. Email us if you need to change it.</p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="full_name">
                          Full name
                          {isFieldRequired("full_name") && <RequiredBadge />}
                        </Label>
                        <Input
                          id="full_name"
                          value={profile.full_name}
                          onChange={(e) => setProfile({ ...profile, full_name: e.target.value.slice(0, 100) })}
                          maxLength={100}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="phone">Phone</Label>
                        <Input
                          id="phone"
                          type="tel"
                          value={profile.phone}
                          onChange={(e) => setProfile({ ...profile, phone: e.target.value.slice(0, 20) })}
                          maxLength={20}
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="city">City</Label>
                        <CityAutocomplete
                          value={profile.city}
                          onValueChange={(value) => setProfile({ ...profile, city: value })}
                          placeholder="Search for a city…"
                          disabled={loading}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="state">State</Label>
                        <DatalistInput
                          id="state"
                          value={profile.state}
                          onValueChange={(value) => setProfile({ ...profile, state: value })}
                          options={US_STATES}
                          placeholder="Type or select state…"
                          disabled={loading}
                        />
                      </div>
                    </div>
                  </form>

                  {saveBar}
                </div>
              </section>

              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">How your name shows up</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Other students see this next to your reviews and answers.</p>
                </header>
                <div>
                  <UserProfileBadge
                    fullName={profile.full_name || null}
                    university={profile.university || null}
                    major={profile.major || null}
                    graduationYear={profile.graduation_year ? parseInt(profile.graduation_year) : null}
                    clinicalHours={profile.clinical_hours ? parseInt(profile.clinical_hours) : null}
                    variant="full"
                  />
                </div>
              </section>
            </TabsContent>

            {/* ─── Academic ─── */}
            <TabsContent value="academic" className="mt-0 space-y-6">
              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">School and application year</h2>
                  <p className="mt-1 text-ui text-muted-foreground">School, major and where you are in the application cycle.</p>
                </header>
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="university">
                        University
                        {isFieldRequired("university") && <RequiredBadge />}
                      </Label>
                      <DatalistInput
                        id="university"
                        value={profile.university}
                        onValueChange={(value) => setProfile({ ...profile, university: value })}
                        options={COMMON_UNIVERSITIES}
                        placeholder="Type or select university…"
                        disabled={loading}
                        allowCustom={true}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="major">
                        Major
                        {isFieldRequired("major") && <RequiredBadge />}
                      </Label>
                      <DatalistInput
                        id="major"
                        value={profile.major}
                        onValueChange={(value) => setProfile({ ...profile, major: value })}
                        options={COMMON_MAJORS}
                        placeholder="Type or select major…"
                        disabled={loading}
                        allowCustom={true}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="graduation_year">
                        Graduation year
                        {isFieldRequired("graduation_year") && <RequiredBadge />}
                      </Label>
                      <DatalistInput
                        id="graduation_year"
                        value={profile.graduation_year}
                        onValueChange={(value) => setProfile({ ...profile, graduation_year: value })}
                        options={graduationYears.map(String)}
                        placeholder="Select year…"
                        disabled={loading}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gpa">GPA</Label>
                      <Input
                        id="gpa"
                        type="number"
                        step="0.01"
                        min="0"
                        max="4"
                        inputMode="decimal"
                        value={profile.gpa}
                        onChange={(e) => setProfile({ ...profile, gpa: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="clinical_hours">Clinical hours (self-reported)</Label>
                      <Input
                        id="clinical_hours"
                        type="number"
                        inputMode="numeric"
                        value={profile.clinical_hours}
                        onChange={(e) => setProfile({ ...profile, clinical_hours: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="pre_med_track">Track</Label>
                      <Input
                        id="pre_med_track"
                        value={profile.pre_med_track}
                        onChange={(e) => setProfile({ ...profile, pre_med_track: e.target.value.slice(0, 100) })}
                        placeholder="e.g. Traditional, post-bacc, career changer"
                        maxLength={100}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="apply_year">Planned application year</Label>
                      <Select
                        value={applyYear ? String(applyYear) : "none"}
                        onValueChange={(v) => {
                          const y = v === "none" ? null : parseInt(v, 10);
                          setApplyYear(y);
                          writeApplyYear(y);
                          toast.success(y ? `Dashboard pace now targets June ${y}.` : "Application year cleared.");
                        }}
                      >
                        <SelectTrigger id="apply_year">
                          <SelectValue placeholder="Not sure yet" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Not sure yet</SelectItem>
                          {applyYearOptions.map((y) => (
                            <SelectItem key={y} value={String(y)}>
                              {y} cycle
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-meta text-muted-foreground">Your dashboard uses this to work out how many hours a week you need. It's only saved on this device.</p>
                    </div>
                  </div>

                  {saveBar}
                </div>
              </section>

              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Resume</h2>
                  <p className="mt-1 text-ui text-muted-foreground">PDF, DOC or DOCX, up to 5 MB. Shared only with sites you apply to.</p>
                </header>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Input
                      id="resume"
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={handleUploadResume}
                      disabled={uploading}
                      className="flex-1"
                      aria-label="Upload resume"
                    />
                    {uploading && <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Uploading" />}
                  </div>
                  {profile.resume_url && resumeSignedUrl && (
                    <p className="flex items-center gap-2 text-ui text-muted-foreground">
                      We have your resume on file.
                      <button type="button" onClick={handleResumeView} className="link inline-flex items-center gap-1 rounded-sm">
                        Download <ExternalLink className="h-3 w-3" aria-hidden />
                      </button>
                    </p>
                  )}
                </div>
              </section>
            </TabsContent>

            {/* ─── Notifications ─── */}
            <TabsContent value="notifications" className="mt-0">
              <section className="border-t border-border pt-8 first:border-t-0 first:pt-0">
                <header className="mb-6">
                  <h2 className="font-sans text-h3 font-semibold text-foreground">Notifications</h2>
                  <p className="mt-1 text-ui text-muted-foreground">Pick what we email you about.</p>
                </header>
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-4 border-y border-border py-4">
                    <div className="space-y-1">
                      <Label htmlFor="email-opt-in-toggle" className="text-ui font-medium">
                        New places near you
                      </Label>
                      <p className="text-meta text-muted-foreground">An email when we add hospitals or clinics near you, plus the odd note about new features.</p>
                    </div>
                    <Switch
                      id="email-opt-in-toggle"
                      checked={profile.email_opt_in}
                      onCheckedChange={(checked) => setProfile({ ...profile, email_opt_in: checked })}
                    />
                  </div>
                  <p className="text-meta text-muted-foreground">
                    We always send account emails: verification links, password resets and updates on applications you sent.
                  </p>
                  {saveBar}
                </div>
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
