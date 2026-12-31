import { safeInternalPath } from "@/lib/safeRedirect";
import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { logAuthEvent } from "@/lib/auditLogger";
import { googleFill } from "@/components/profile/profileLogic";
import {
  OAUTH_PENDING_KEY,
  trackAuthViewed,
  trackFeature,
  trackGuestModeEntered,
  trackLogin,
  trackSignupCompleted,
  trackSignupStarted,
} from "@/lib/tracking";
import { setRememberMePreference, getRememberMePreference, useAuth, IDLE_SIGNOUT_FLAG } from "@/hooks/useAuth";
import { migrateGuestDataToUser } from "@/lib/guestMigration";
import { z } from "zod";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { useDebounce } from "@/hooks/useDebounce";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";
import { FieldError } from "@/components/auth/PasswordInput";
import SignInForm from "@/components/auth/SignInForm";
import SignUpForm from "@/components/auth/SignUpForm";
import type { AuthField, FieldErrors, HospitalOption } from "@/components/auth/types";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useEmailConfigured } from "@/hooks/useEmailConfigured";
import { RESET_PAUSED_COPY, SIGN_IN_FAILED_COPY, resetOutcome, signupEmailCopy } from "@/lib/email/clientLogic";
import { sendVerificationEmail } from "@/lib/email/sendVerification";
import { markSignupTracked, oauthReturnKind, recordSignupContext, wasSignupTracked } from "@/lib/signupContext";

type AuthMode = "signin" | "signup";

const emailField = z.string().trim().email({ message: "Enter a valid email address." }).max(255);
const fieldSchemas: Record<AuthField, z.ZodTypeAny> = {
  email: emailField,
  password: z.string().min(1, { message: "Enter your password." }),
  fullName: z.string().trim().min(1, { message: "Enter your name." }).max(100),
  phone: z
    .string()
    .max(20, { message: "Phone number is too long." })
    .refine((v) => v === "" || /^[+()\d\s.-]{7,20}$/.test(v), { message: "Enter a valid phone number." }),
};

// Google icon SVG component
const GoogleIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

const loginSchema = z.object({
  email: z.string().email({ message: "Enter a valid email address." }).max(255),
  password: z.string().min(1, { message: "Enter your password." }),
});

const signupSchema = z.object({
  email: z.string().email({ message: "Enter a valid email address." }).max(255),
  password: z.string()
    .min(8, { message: "Password needs at least 8 characters with both letters and numbers." })
    .max(128)
    .refine((val) => /[a-zA-Z]/.test(val) && /[0-9]/.test(val), {
      message: "Password needs at least 8 characters with both letters and numbers."
    }),
  fullName: z.string().trim().min(1, { message: "Full name is required." }).max(100).optional(),
  phone: z.string().max(20).optional().or(z.literal("")),
});

const Auth = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: AuthMode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const { enterGuestMode, isGuest } = useAuth();
  // Only allow same-origin relative paths as redirect targets to prevent open redirect.
  const rawRedirect = new URLSearchParams(location.search).get('redirect');
  const redirectTo = safeInternalPath(rawRedirect);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [showForgotPassword, setShowForgotPassword] = useState(() => searchParams.get("view") === "forgot");
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [resetPaused, setResetPaused] = useState(false);
  const emailStatus = useEmailConfigured();
  // While sending is off, say so up front instead of promising a link.
  const resetUnavailable = resetPaused || (!emailStatus.isLoading && !emailStatus.configured);
  // Set by useAuth when it signed the person out after a long time away.
  const [idleNotice] = useState(() => {
    try {
      return sessionStorage.getItem(IDLE_SIGNOUT_FLAG) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!idleNotice) return;
    try {
      sessionStorage.removeItem(IDLE_SIGNOUT_FLAG);
    } catch {
      /* storage unavailable */
    }
  }, [idleNotice]);
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());
  const [showPassword, setShowPassword] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [authRedirecting, setAuthRedirecting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const isSubmittingRef = useRef(false);
  const authInitRef = useRef(false);

  // Hospital signup fields
  const [isHospitalSignup, setIsHospitalSignup] = useState(false);
  const [hospitalName, setHospitalName] = useState("");
  const [hospitalWebsite, setHospitalWebsite] = useState("");
  const [hospitalAddress, setHospitalAddress] = useState("");
  const [hospitalDescription, setHospitalDescription] = useState("");
  const redirectStartRef = useRef<number | null>(null);

  // Opportunity search state
  const [hospitalSearchQuery, setHospitalSearchQuery] = useState("");
  const [hospitalSearchResults, setHospitalSearchResults] = useState<HospitalOption[]>([]);
  const [selectedOpportunity, setSelectedOpportunity] = useState<HospitalOption | null>(null);
  const [hospitalSearchLoading, setHospitalSearchLoading] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [emailPreFilled, setEmailPreFilled] = useState(false);
  const debouncedHospitalSearch = useDebounce(hospitalSearchQuery, 300);

  useEffect(() => {
    // Warm likely post-auth routes to reduce redirect flicker.
    const preload = () => {
      void import("./Dashboard");
      void import("./PendingApproval");
      void import("./CheckEmail");
    };

    const idleCallback = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (idleCallback) {
      idleCallback(preload);
      return;
    }

    const timeoutId = window.setTimeout(preload, 150);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // auth_viewed on mount and whenever the sign-in / sign-up tab changes.
  useEffect(() => {
    trackAuthViewed({ mode, from: redirectTo || undefined });
  }, [mode, redirectTo]);

  const changeMode = useCallback(
    (next: AuthMode) => {
      setAuthError("");
      setFieldErrors({});
      const params = new URLSearchParams(searchParams);
      if (next === "signup") params.set("mode", "signup");
      else params.delete("mode");
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const clearFieldError = useCallback((field: AuthField) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }, []);

  /** Blur validation: only flags fields that have content (or were already flagged). */
  const validateField = useCallback(
    (field: AuthField) => {
      const values: Record<AuthField, string> = { email, password, fullName, phone };
      const value = values[field];
      if (!value && field !== "phone") return;
      if (field === "password" && mode === "signin") return;
      const schema = field === "password" ? signupSchema.shape.password : fieldSchemas[field];
      const result = schema.safeParse(value);
      setFieldErrors((prev) => ({ ...prev, [field]: result.success ? undefined : result.error.errors[0]?.message }));
    },
    [email, password, fullName, phone, mode],
  );

  const applyZodErrors = (error: z.ZodError, prefix: string) => {
    const next: FieldErrors = {};
    for (const issue of error.errors) {
      const key = issue.path[0] as AuthField | undefined;
      if (key && !next[key]) next[key] = issue.message;
    }
    setFieldErrors(next);
    const first = (["fullName", "email", "phone", "password"] as AuthField[]).find((k) => next[k]);
    if (first) document.getElementById(`${prefix}-${first === "fullName" ? "name" : first}`)?.focus();
  };

  const trackOAuthReturn = (user: { id: string; created_at?: string; app_metadata?: Record<string, unknown> }) => {
    let pending = false;
    try {
      pending = !!sessionStorage.getItem(OAUTH_PENDING_KEY);
      sessionStorage.removeItem(OAUTH_PENDING_KEY);
    } catch {
      /* storage unavailable */
    }
    const providers = Array.isArray(user.app_metadata?.providers) ? (user.app_metadata?.providers as string[]) : [];
    const kind = oauthReturnKind({
      pending,
      createdAtMs: user.created_at ? Date.parse(user.created_at) : NaN,
      nowMs: Date.now(),
      isGoogle: user.app_metadata?.provider === "google" || providers.includes("google"),
      alreadyTracked: wasSignupTracked(user.id),
    });
    if (kind === "signup") {
      trackSignupCompleted("google");
      markSignupTracked(user.id);
      void recordSignupContext(user);
    } else if (kind === "login") {
      trackLogin(user.id, "google");
    }
  };

  /** After Google sign-in, fill a blank name/avatar from Google's profile. Never blocks or asks anything. */
  const fillProfileFromGoogle = async (user: { id: string; app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> }) => {
    try {
      const providers = Array.isArray(user.app_metadata?.providers) ? (user.app_metadata?.providers as string[]) : [];
      if (user.app_metadata?.provider !== "google" && !providers.includes("google")) return;
      const { data: row } = await supabase.from("profiles").select("full_name, avatar_url").eq("id", user.id).maybeSingle();
      const patch = googleFill(row, user.user_metadata);
      if (Object.keys(patch).length === 0) return;
      const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
      if (!error) trackFeature("onboarding", "profile_autofilled_from_google", { name: !!patch.full_name, avatar: !!patch.avatar_url });
    } catch {
      /* best effort: the profile page lets them fill this in later */
    }
  };

  const handleGuestMode = () => {
    trackGuestModeEntered({ from: "auth" });
    enterGuestMode();
    navigate(redirectTo || "/opportunities");
  };

  // Check hospital account status and redirect accordingly.
  // For student accounts (no hospital membership), honors redirectTo if present.
  const redirectByAccountType = useCallback(async (userId: string) => {
    if (redirectStartRef.current === null) {
      redirectStartRef.current = performance.now();
    }

    // Fetch hospital membership, admin role, and current user in parallel.
    const [{ data: memberships }, { data: { user: currentUser } }, { data: adminRole }] = await Promise.all([
      supabase
        .from("hospital_members")
        .select("hospital_accounts!inner(account_status)")
        .eq("user_id", userId)
        .eq("role", "owner"),
      supabase.auth.getUser(),
      supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
    ]);

    // Super-admin always goes to /dashboard (admin panel), regardless of any
    // hospital_pages admin_email match that might otherwise redirect them.
    if (adminRole) {
      navigate("/dashboard");
      return;
    }

    if (!memberships?.length) {
      // Check if this user is a hospital page admin by email (new system).
      const userEmail = currentUser?.email;
      if (userEmail) {
        const { data: page } = await supabase
          .from("hospital_pages")
          .select("id")
          .eq("admin_user_id", currentUser?.id ?? "")
          .limit(1)
          .maybeSingle();
        if (page) {
          navigate("/hospital-dashboard");
          return;
        }
      }
      const stored = sessionStorage.getItem('postAuthRedirect');
      if (stored) sessionStorage.removeItem('postAuthRedirect');
      navigate(redirectTo || safeInternalPath(stored) || "/dashboard");
      return;
    }

    const hasApproved = memberships.some((m) => {
      const account = Array.isArray(m.hospital_accounts) ? m.hospital_accounts[0] : m.hospital_accounts;
      return account?.account_status === "approved";
    });

    if (import.meta.env.DEV && redirectStartRef.current !== null) {
      const elapsed = Math.round(performance.now() - redirectStartRef.current);
      console.info(`[Perf] Auth redirect decision in ${elapsed}ms`);
    }

    navigate(hasApproved ? "/hospital-dashboard" : "/pending-approval");
  }, [navigate, redirectTo]);

  useEffect(() => {
    if (authInitRef.current) return;
    authInitRef.current = true;

    const handleAuthCallback = async () => {
      // Check for OAuth callback in URL hash (for Google Sign-In)
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (accessToken) {
        setAuthRedirecting(true);
        redirectStartRef.current = performance.now();
        // Set the session from the OAuth callback
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken || '',
        });

        if (data.session && !error) {
          window.history.replaceState(null, '', window.location.pathname);
          const userId = data.session.user.id;
          const convertedFromGuest = isGuest;
          trackOAuthReturn(data.session.user);
          void fillProfileFromGoogle(data.session.user);
          void migrateGuestDataToUser(userId, { convertedFromGuest });
          await redirectByAccountType(userId);
          return;
        }
      }

      // Check for existing session
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setAuthRedirecting(true);
        redirectStartRef.current = performance.now();
        const userId = session.user.id;
        const convertedFromGuest = isGuest;
        trackOAuthReturn(session.user);
        void fillProfileFromGoogle(session.user);
        void migrateGuestDataToUser(userId, { convertedFromGuest });
        await redirectByAccountType(userId);
      }
    };

    handleAuthCallback();
  }, [isGuest, redirectByAccountType]);

  // Search opportunities when debounced query changes
  useEffect(() => {
    if (!isHospitalSignup || !debouncedHospitalSearch.trim() || selectedOpportunity) return;

    const searchOpportunities = async () => {
      setHospitalSearchLoading(true);
      try {
        const escaped = debouncedHospitalSearch.trim().replace(/[%_\\]/g, "\\$&");
        const pattern = `%${escaped}%`;
        const { data, error } = await supabase
          .from("opportunities")
          .select("id, name, location, type, website")
          .or(`name.ilike.${pattern.replace(/,/g, "\\,")},location.ilike.${pattern.replace(/,/g, "\\,")}`)
          .order("name")
          .limit(15);

        if (error) throw error;
        setHospitalSearchResults(data || []);
        setShowSearchResults(true);
      } catch {
        setHospitalSearchResults([]);
      } finally {
        setHospitalSearchLoading(false);
      }
    };

    searchOpportunities();
  }, [debouncedHospitalSearch, isHospitalSignup, selectedOpportunity]);

  // The clinic admin address is no longer prefilled here: it is private (hospital_pages_private) and must not be readable before sign-in.

  const handleGoogleSignIn = async () => {
    if (googleLoading) return;
    setGoogleLoading(true);

    try {
      // Save "remember me" preference BEFORE OAuth redirect
      // This ensures the useAuth hook picks it up when user returns
      setRememberMePreference(rememberMe);

      if (mode === "signup") trackSignupStarted("google");
      try {
        sessionStorage.setItem(OAUTH_PENDING_KEY, mode);
      } catch {
        /* storage unavailable */
      }

      if (redirectTo) sessionStorage.setItem('postAuthRedirect', redirectTo);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth`,
        },
      });

      if (error) throw error;
    } catch (error) {
      console.error("Google sign-in error:", error);
      toast.error("Failed to sign in with Google. Try again in a moment.");
      setGoogleLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent double submission
    if (isSubmittingRef.current || loading) {
      return;
    }

    const parsed = signupSchema.safeParse({ email: email.trim(), password, fullName, phone });
    if (!parsed.success) {
      applyZodErrors(parsed.error, "signup");
      return;
    }
    setFieldErrors({});
    trackSignupStarted(isHospitalSignup ? "hospital" : "email");

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      const validatedData = parsed.data;

      const { data, error } = await supabase.auth.signUp({
        email: validatedData.email,
        password: validatedData.password,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
          data: {
            full_name: validatedData.fullName,
          },
        },
      });

      if (error) throw error;

      // Supabase returns a user with empty identities when the email already exists
      // (instead of an error, for security). Detect this and give a helpful message.
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        setFieldErrors({ email: "An account with this email already exists. Sign in or reset your password." });
        return;
      }

      if (data.user) {
        const profileUpdates: Record<string, unknown> = {
          email_opt_in: emailOptIn,
        };
        if (validatedData.phone) {
          profileUpdates.phone = validatedData.phone;
        }

        const { error: profileError } = await supabase
          .from("profiles")
          .update(profileUpdates)
          .eq("id", data.user.id);
        if (profileError) console.error("Sign-up profile update failed", profileError);

        // The checkbox is the real "new places" preference too, not only the older profile flag.
        if (emailOptIn && !isHospitalSignup) {
          const prefs = supabase as unknown as {
            from: (t: string) => { upsert: (row: Record<string, unknown>, opts: { onConflict: string }) => PromiseLike<{ error: unknown }> };
          };
          const { error: prefError } = await prefs
            .from("email_preferences")
            .upsert({ user_id: data.user.id, openings: true }, { onConflict: "user_id" });
          if (prefError) console.error("Sign-up email preference save failed", prefError);
        }

        if (isHospitalSignup && hospitalName.trim()) {
          try {
            // 1) Create the hospital record
            const { data: hospital, error: hospitalInsertError } = await supabase
              .from("hospitals")
              .insert({
                name: hospitalName.trim(),
                address: hospitalAddress.trim() || null,
                website: hospitalWebsite.trim() || null,
                submitted_by_user_id: data.user.id,
              })
              .select("id")
              .single();

            if (hospitalInsertError || !hospital) {
              console.error("Hospital insert failed:", hospitalInsertError);
              toast.error(`Account created but hospital profile failed to save. Email ${SUPPORT_EMAIL} and we will sort it out.`);
              return;
            }

            // 2) Create the hospital account (pending admin approval)
            const { data: account, error: accountError } = await supabase
              .from("hospital_accounts")
              .insert({
                hospital_id: hospital.id,
                account_status: "pending",
                contact_email: validatedData.email,
                contact_phone: validatedData.phone || null,
                description: hospitalDescription.trim() || null,
              })
              .select("id")
              .single();

            if (accountError || !account) {
              console.error("Hospital account insert failed:", accountError);
              toast.error(`Account created but hospital profile failed to save. Email ${SUPPORT_EMAIL} and we will sort it out.`);
              return;
            }

            // 3) Add the user as the owner of this hospital account
            const { error: memberError } = await supabase
              .from("hospital_members")
              .insert({
                account_id: account.id,
                user_id: data.user.id,
                role: "owner",
              });

            if (memberError) {
              console.error("Hospital member insert failed:", memberError);
              toast.error(`Account created but hospital profile failed to save. Email ${SUPPORT_EMAIL} and we will sort it out.`);
              return;
            }

            // (Hospital sign-ups no longer self-mark email_verified: the column is server-controlled.)
          } catch (hospitalFlowError) {
            console.error("Hospital signup flow failed:", hospitalFlowError);
            toast.error(`Account created but hospital profile failed to save. Email ${SUPPORT_EMAIL} and we will sort it out.`);
            return;
          }
        }
      }

      if (data.user) {
        const userId = data.user.id;
        const convertedFromGuest = isGuest;
        logAuthEvent("signup", { email: validatedData.email });
        trackSignupCompleted(isHospitalSignup ? "hospital" : "email");
        void recordSignupContext(data.user); // no-op without a session; PageViewTracker retries after the first sign-in
        await migrateGuestDataToUser(userId, { convertedFromGuest });

        if (isHospitalSignup) {
          // Hospital accounts: skip email verification, go straight to pending approval
          toast.success("Account created. We check hospital accounts by hand, usually within a day or two.");
          await redirectByAccountType(userId);
        } else {
          await supabase
            .from("profiles")
            .update({ dashboard_tutorial_complete: convertedFromGuest })
            .eq("id", userId);
          // Student accounts: send verification email but allow immediate use
          const outcome = await sendVerificationEmail({
            userId,
            email: validatedData.email,
            fullName: validatedData.fullName || "User",
          });
          toast.success(signupEmailCopy(outcome));
          const checkEmailUrl = `/check-email?email=${encodeURIComponent(validatedData.email)}&uid=${encodeURIComponent(userId)}&name=${encodeURIComponent(validatedData.fullName || "User")}&status=${outcome}${redirectTo ? `&redirect=${encodeURIComponent(redirectTo)}` : ''}`;
          navigate(checkEmailUrl);
        }
      }
    } catch (error: unknown) {
      console.error("Sign up error:", error);

      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      } else {
        let errorMsg = "";
        if (error instanceof Error) {
          errorMsg = error.message;
        } else if (error && typeof error === 'object') {
          if ('message' in error && typeof error.message === 'string') {
            errorMsg = error.message;
          } else if ('error' in error && typeof error.error === 'string') {
            errorMsg = error.error;
          }
        }

        const lowerMsg = errorMsg.toLowerCase();

        if (lowerMsg.includes('already') || lowerMsg.includes('registered') || lowerMsg.includes('exists')) {
          setFieldErrors({ email: "An account with this email already exists. Sign in or reset your password." });
        } else if (lowerMsg.includes('password') || lowerMsg.includes('length') || lowerMsg.includes('character')) {
          setFieldErrors({ password: "Password needs at least 8 characters with both letters and numbers." });
        } else if (lowerMsg.includes('rate') || lowerMsg.includes('too many')) {
          toast.error("Too many attempts. Wait a minute, then try again.");
        } else if (errorMsg) {
          toast.error(errorMsg);
        } else {
          toast.error("Something went wrong creating your account. Try again in a moment.");
        }
      }
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent double submission
    if (isSubmittingRef.current || loading) {
      return;
    }

    setAuthError("");
    const parsed = loginSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      applyZodErrors(parsed.error, "signin");
      return;
    }
    setFieldErrors({});

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      const validatedData = parsed.data;

      setRememberMePreference(rememberMe);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: validatedData.email,
        password: validatedData.password,
      });

      if (error) {
        logAuthEvent("login_failure", { email: validatedData.email });
        throw error;
      }

      if (data.user) {
        const userId = data.user.id;
        const convertedFromGuest = isGuest;
        logAuthEvent("login_success", { email: validatedData.email });
        trackLogin(userId, "email");
        toast.success("Signed in.");
        await migrateGuestDataToUser(userId, { convertedFromGuest });
        await redirectByAccountType(userId);
        return;
      }

      logAuthEvent("login_success", { email: validatedData.email });
      toast.success("Signed in.");
      if (data.user) {
        const userId = data.user.id;
        const convertedFromGuest = isGuest;
        await migrateGuestDataToUser(userId, { convertedFromGuest });
        await redirectByAccountType(userId);
      } else {
        navigate("/dashboard");
      }
    } catch (error: unknown) {
      if (error instanceof z.ZodError) {
        setAuthError(error.errors[0].message);
      } else {
        console.error("Sign in error:", error);
        const errorMsg = error instanceof Error ? error.message.toLowerCase() : "";

        if (errorMsg.includes('invalid login credentials') || errorMsg.includes('invalid_credentials')) {
          setAuthError(SIGN_IN_FAILED_COPY);
        } else if (errorMsg.includes('rate') || errorMsg.includes('too many')) {
          setAuthError("Too many login attempts. Wait a minute, then try again.");
        } else if (errorMsg.includes('email not confirmed')) {
          setAuthError("Verify your email first. The link is in the email we sent when you signed up.");
        } else {
          setAuthError("Something went wrong signing in. Try again in a moment.");
        }
      }
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailCheck = emailField.safeParse(email);
    if (!emailCheck.success) {
      setFieldErrors({ email: emailCheck.error.errors[0]?.message });
      return;
    }

    // Prevent double submission
    if (isSubmittingRef.current || loading) {
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-password-reset", {
        body: { email: emailCheck.data, origin: window.location.origin },
      });

      const failure = error ?? (data?.error ? new Error(data.error) : null);
      const outcome = resetOutcome(data, failure);
      if (outcome === "paused") {
        setResetPaused(true);
        return;
      }
      if (outcome === "failed") throw failure ?? new Error("reset failed");

      setResetEmailSent(true);
      toast.success("If an account exists, a password reset email will be sent.");
    } catch (error: unknown) {
      // Sanitize error message
      const errorMessage = error instanceof Error && (error.message?.includes("rate limit") || error.message?.includes("too many"))
        ? "Too many requests. Wait a minute, then try again."
        : "Failed to send reset email. Try again in a moment.";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleHospitalSelect = (opp: HospitalOption) => {
    setSelectedOpportunity(opp);
    setHospitalName(opp.name);
    setHospitalWebsite(opp.website || "");
    setHospitalAddress(opp.location || "");
    setShowSearchResults(false);
    setHospitalSearchQuery("");
  };

  const handleHospitalClear = () => {
    setSelectedOpportunity(null);
    setHospitalName("");
    setHospitalWebsite("");
    setHospitalAddress("");
    setHospitalSearchQuery("");
    setHospitalSearchResults([]);
    setEmailPreFilled(false);
  };

  const googleButton = (
    <Button
      type="button"
      variant="outline"
      className="w-full gap-2"
      onClick={handleGoogleSignIn}
      disabled={googleLoading || loading}
    >
      {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <GoogleIcon />}
      Continue with Google
    </Button>
  );

  // Forgot-password view
  if (showForgotPassword) {
    return (
      <AuthShell backTo={null}>
        <SEO title="Reset your password" path="/auth" noindex />
        <button
          type="button"
          onClick={() => {
            setShowForgotPassword(false);
            setResetEmailSent(false);
            setResetPaused(false);
            trackAuthViewed({ mode });
          }}
          className="mb-6 inline-flex items-center gap-1.5 rounded-md text-ui text-muted-foreground transition-[color] duration-150 hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to sign in
        </button>
        {resetUnavailable ? (
          <div>
            <h1 className="font-display text-h2 font-medium text-foreground">Reset by email is paused</h1>
            <p className="mt-2 text-ui text-muted-foreground">{RESET_PAUSED_COPY}</p>
            <p className="mt-2 text-ui text-muted-foreground">
              Or email <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
            </p>
            <Button asChild className="mt-6 w-full">
              <Link to="/contact">Contact us</Link>
            </Button>
          </div>
        ) : resetEmailSent ? (
          <div>
            <AuthStatusIcon>
              <MailCheck className="h-6 w-6" aria-hidden />
            </AuthStatusIcon>
            <h1 className="text-center font-display text-h2 font-medium text-foreground">Check your email</h1>
            <p className="mt-2 text-center text-ui text-muted-foreground">
              If an account exists for <span className="font-medium text-foreground">{email}</span>, we've sent a link
              to reset your password.
            </p>
            <p className="inset-text mt-6 text-ui text-foreground">
              The link works for an hour. If it isn't there in a couple of minutes, check spam and promotions.
            </p>
          </div>
        ) : (
          <div>
            <h1 className="font-display text-h2 font-medium text-foreground">Reset your password</h1>
            <p className="mt-2 text-ui text-muted-foreground">Type the email you signed up with and we'll send you a link to set a new one.</p>
            <form onSubmit={handleForgotPassword} className="mt-6 space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="reset-email">Email</Label>
                <Input
                  id="reset-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@university.edu"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError("email");
                  }}
                  onBlur={() => validateField("email")}
                  required
                  disabled={loading}
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? "reset-email-error" : undefined}
                  autoFocus
                />
                <FieldError id="reset-email-error" message={fieldErrors.email} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                {loading ? "Sending…" : "Send reset link"}
              </Button>
            </form>
          </div>
        )}
      </AuthShell>
    );
  }

  if (authRedirecting) {
    return (
      <AuthShell variant="centered" backTo={null}>
        <SEO title="Signing you in" path="/auth" noindex />
        <div role="status" aria-live="polite" className="py-6 text-center">
          <Loader2 className="mx-auto mb-4 h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
          <p className="font-medium text-foreground">Signing you in…</p>
          <p className="mt-1 text-ui text-muted-foreground">Taking you to your dashboard.</p>
        </div>
      </AuthShell>
    );
  }

  const isSignup = mode === "signup";

  return (
    <AuthShell>
      <SEO
        title={isSignup ? "Create your free account" : "Sign in"}
        description="Sign in or create a free account to save clinical opportunities, track your hours, and build your pre-med application."
        path="/auth"
        noindex
      />

      <div className="mb-6">
        <h1 className="font-display text-h2 font-medium text-foreground">
          {isSignup ? "Create your free account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-ui text-muted-foreground">
          {isSignup
            ? "Save places you want to call and keep your hours somewhere safer than your notes app."
            : "Your saved places and hours are where you left them."}
        </p>
        {idleNotice && !isSignup && (
          <p className="inset-text mt-4 text-ui text-foreground" role="status">
            You were signed out after a long time away. Your work was saved.
          </p>
        )}
      </div>

      <Tabs value={mode} onValueChange={(v) => changeMode(v as AuthMode)} className="w-full">
        <TabsList className="mb-6 grid w-full grid-cols-2">
          <TabsTrigger value="signin">Sign in</TabsTrigger>
          <TabsTrigger value="signup">Sign up</TabsTrigger>
        </TabsList>

        {googleButton}

        <div className="my-6 flex items-center gap-3" role="separator">
          <span className="h-px flex-1 bg-border" />
          <span className="text-meta text-muted-foreground">or use email</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <TabsContent value="signin" className="mt-0">
          <SignInForm
            email={email}
            onEmailChange={(v) => {
              setEmail(v);
              clearFieldError("email");
            }}
            password={password}
            onPasswordChange={(v) => {
              setPassword(v);
              clearFieldError("password");
            }}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword((prev) => !prev)}
            rememberMe={rememberMe}
            onRememberMeChange={setRememberMe}
            loading={loading}
            googleLoading={googleLoading}
            onSubmit={handleSignIn}
            onForgotPassword={() => {
              setFieldErrors({});
              setShowForgotPassword(true);
              trackAuthViewed({ mode: "reset" });
            }}
            authError={authError}
            fieldErrors={fieldErrors}
            onFieldBlur={validateField}
          />
        </TabsContent>

        <TabsContent value="signup" className="mt-0">
          <SignUpForm
            email={email}
            onEmailChange={(v) => {
              setEmail(v);
              clearFieldError("email");
            }}
            password={password}
            onPasswordChange={(v) => {
              setPassword(v);
              clearFieldError("password");
            }}
            fullName={fullName}
            onFullNameChange={(v) => {
              setFullName(v);
              clearFieldError("fullName");
            }}
            phone={phone}
            onPhoneChange={(v) => {
              setPhone(v);
              clearFieldError("phone");
            }}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword((prev) => !prev)}
            emailOptIn={emailOptIn}
            onEmailOptInChange={setEmailOptIn}
            emailPreFilled={emailPreFilled}
            onEmailPreFilledChange={setEmailPreFilled}
            isHospitalSignup={isHospitalSignup}
            onIsHospitalSignupChange={setIsHospitalSignup}
            selectedOpportunity={selectedOpportunity}
            hospitalSearchQuery={hospitalSearchQuery}
            onHospitalSearchQueryChange={setHospitalSearchQuery}
            hospitalSearchResults={hospitalSearchResults}
            hospitalSearchLoading={hospitalSearchLoading}
            showSearchResults={showSearchResults}
            onShowSearchResults={setShowSearchResults}
            debouncedHospitalSearch={debouncedHospitalSearch}
            onHospitalSelect={handleHospitalSelect}
            onHospitalClear={handleHospitalClear}
            loading={loading}
            googleLoading={googleLoading}
            onSubmit={handleSignUp}
            fieldErrors={fieldErrors}
            onFieldBlur={validateField}
          />
        </TabsContent>
      </Tabs>

      {!isGuest && (
        <p className="mt-6 text-center text-ui text-muted-foreground">
          Just looking?{" "}
          <button
            type="button"
            onClick={handleGuestMode}
            disabled={loading || googleLoading}
            className="link rounded-sm font-medium disabled:opacity-50"
          >
            Browse as a guest
          </button>
        </p>
      )}
    </AuthShell>
  );
};

export default Auth;
