import { safeInternalPath } from "@/lib/safeRedirect";
import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Loader2, Mail } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { OAUTH_PENDING_KEY, trackSignupStarted } from "@/lib/tracking";
import { logger } from "@/lib/logger";
import { rememberPendingSave } from "@/lib/pendingSave";

interface SignInPromptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Completes "to …", e.g. "save this opportunity". */
  action?: string;
  /** Replaces the whole "Sign in to {action}" title (e.g. "Create a free account to save this place and we'll tell you when it opens"). */
  heading?: string;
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
export function SignInPrompt({ open, onOpenChange, action = "continue", heading, returnTo }: SignInPromptProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [googleLoading, setGoogleLoading] = useState(false);
  const target = returnTo ?? `${location.pathname}${location.search}`;
  const safeTarget = safeInternalPath(target) ?? "/opportunities";

  const handleGoogle = async () => {
    if (googleLoading) return;
    setGoogleLoading(true);
    trackSignupStarted("google", { from: "sign_in_prompt" });
    try {
      // Auth.tsx reads this key after the OAuth round trip.
      sessionStorage.setItem("postAuthRedirect", safeTarget);
      // Without this flag Auth.tsx emits no signup_completed / login event after the round trip.
      sessionStorage.setItem(OAUTH_PENDING_KEY, "signup");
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
          <DialogTitle className="text-h3">{heading ?? `Sign in to ${action}`}</DialogTitle>
          <DialogDescription className="pt-1">
            It's free. An account lets you save places, log your hours and leave reviews.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-6 flex flex-col gap-2.5">
          <Button variant="outline" onClick={handleGoogle} disabled={googleLoading} className="w-full gap-2">
            {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
            Continue with Google
          </Button>
          <Button onClick={() => handleEmail("signup")} className="w-full gap-2">
            <Mail className="h-4 w-4" aria-hidden="true" />
            Sign up with email
          </Button>
        </div>

        <p className="mt-5 text-ui text-muted-foreground">
          Already have an account?{" "}
          <button
            type="button"
            onClick={() => handleEmail("signin")}
            className="font-medium text-primary underline decoration-1 underline-offset-[0.16em] hover:text-primary-hover hover:decoration-[3px]"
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
 * visitor may proceed, otherwise opens the sign-in prompt. Private actions (saving, tracking,
 * opening application links) never need a verified email; only public posts (reviews, Q&A)
 * and purchases check verification, in their own components.
 * Render `gate` once in the component tree.
 */
export function useAccountGate() {
  const { user, isReady } = useAuth();
  const [prompt, setPrompt] = useState<{ action: string; heading?: string } | null>(null);

  const ensure = useCallback(
    (action: string, intent?: { saveOpportunityId?: string; heading?: string }): boolean => {
      if (!isReady) return false;
      if (!user) {
        // The save is done for them right after sign-in (see PendingSaveRunner), on both the Google and email paths.
        if (intent?.saveOpportunityId) rememberPendingSave(intent.saveOpportunityId, Date.now(), `${window.location.pathname}${window.location.search}`);
        setPrompt({ action, heading: intent?.heading });
        return false;
      }
      return true;
    },
    [user, isReady],
  );

  const close = useCallback((open: boolean) => {
    if (!open) setPrompt(null);
  }, []);

  const gate = <SignInPrompt open={!!prompt} onOpenChange={close} action={prompt?.action} heading={prompt?.heading} />;

  return { ensure, gate, user };
}
