import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bookmark, Loader2, Mail } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { VerificationGate } from "@/components/VerificationGate";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { trackSignupStarted } from "@/lib/tracking";
import { logger } from "@/lib/logger";

interface SignInPromptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Completes "to …", e.g. "save this opportunity". */
  action?: string;
  /** Where to land after sign-in (defaults to the current URL). */
  returnTo?: string;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

/**
 * Inline sign-in prompt for gated actions on public pages (save, apply, review, Q&A).
 * Keeps the visitor on the page and returns them here after authenticating.
 */
export function SignInPrompt({ open, onOpenChange, action = "continue", returnTo }: SignInPromptProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [googleLoading, setGoogleLoading] = useState(false);
  const target = returnTo ?? `${location.pathname}${location.search}`;
  const safeTarget = target.startsWith("/") ? target : "/opportunities";

  const handleGoogle = async () => {
    if (googleLoading) return;
    setGoogleLoading(true);
    trackSignupStarted("google", { from: "sign_in_prompt" });
    try {
      // Auth.tsx reads this key after the OAuth round trip.
      sessionStorage.setItem("postAuthRedirect", safeTarget);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth` },
      });
      if (error) throw error;
    } catch (err) {
      logger.error("Google sign-in failed", err);
      setGoogleLoading(false);
      navigate(`/auth?redirect=${encodeURIComponent(safeTarget)}`);
    }
  };

  const handleEmail = (mode: "signup" | "signin") => {
    onOpenChange(false);
    navigate(`/auth?mode=${mode}&redirect=${encodeURIComponent(safeTarget)}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-0 p-6">
        <DialogHeader className="items-start text-left">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-brand-soft">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </div>
          <DialogTitle className="text-xl">Sign in to {action}</DialogTitle>
          <DialogDescription className="pt-1">
            ClinicalHours is free. Create an account to save opportunities, track your hours and share reviews.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-6 flex flex-col gap-2.5">
          <Button size="lg" variant="outline" onClick={handleGoogle} disabled={googleLoading} className="w-full gap-2">
            {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
            Continue with Google
          </Button>
          <Button size="lg" onClick={() => handleEmail("signup")} className="w-full gap-2">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Sign up with email
          </Button>
        </div>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <button
            type="button"
            onClick={() => handleEmail("signin")}
            className="font-medium text-brand-soft underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
          >
            Sign in
          </button>
        </p>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Gate auth-only actions in-page. `ensure("save this opportunity")` returns true when the
 * visitor may proceed, otherwise opens the sign-in prompt (or the verify-email gate).
 * Render `gate` once in the component tree.
 */
export function useAccountGate() {
  const { user, isReady } = useAuth();
  const { needsVerification } = useEmailVerified();
  const [prompt, setPrompt] = useState<{ kind: "signin" | "verify"; action: string } | null>(null);

  const ensure = useCallback(
    (action: string): boolean => {
      if (!isReady) return false;
      if (!user) {
        setPrompt({ kind: "signin", action });
        return false;
      }
      if (needsVerification) {
        setPrompt({ kind: "verify", action });
        return false;
      }
      return true;
    },
    [user, isReady, needsVerification],
  );

  const close = useCallback((open: boolean) => {
    if (!open) setPrompt(null);
  }, []);

  const gate = (
    <>
      <SignInPrompt open={prompt?.kind === "signin"} onOpenChange={close} action={prompt?.action} />
      <VerificationGate open={prompt?.kind === "verify"} onOpenChange={close} action={prompt?.action} />
    </>
  );

  return { ensure, gate, user };
}
