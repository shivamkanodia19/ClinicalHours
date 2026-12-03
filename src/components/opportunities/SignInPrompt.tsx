import { safeInternalPath } from "@/lib/safeRedirect";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, Loader2, Mail } from "lucide-react";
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
import { rememberPendingIntent, rememberPendingSave, type PendingIntent } from "@/lib/pendingSave";
import { GATE_BULLETS, gateHeading, surfaceOf, triggerOf } from "@/lib/accountWall";
import { trackWallClick, trackWallShown } from "@/lib/accountWallTracking";

interface SignInPromptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Completes "Create a free account to …", e.g. "save this opportunity". */
  action?: string;
  /** Replaces the whole title (e.g. "Create a free account to get the application link for {name}"). */
  heading?: string;
  /** What opened the sheet, for the gate funnel (defaults to the action text). */
  trigger?: string;
  /** Where to land after sign-in (defaults to the current URL). */
  returnTo?: string;
  /** Called when the visitor picks Google, email sign-up or Sign in, before we leave the page. */
  onMethodChosen?: () => void;
}

/** Starts the Google round trip and returns to `safeTarget` afterwards. Throws when Google sign-in cannot start. */
export async function startGoogleSignup(safeTarget: string, from: string): Promise<void> {
  trackSignupStarted("google", { from });
  // Auth.tsx reads this key after the OAuth round trip.
  sessionStorage.setItem("postAuthRedirect", safeTarget);
  // Without this flag Auth.tsx emits no signup_completed / login event after the round trip.
  sessionStorage.setItem(OAUTH_PENDING_KEY, "signup");
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth` },
  });
  if (error) throw error;
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

/** The three buttons, the sign-in line and the fine print. Shared by the sheet and the metered nudge. Fires the gate funnel events. */
export function SignUpActions({
  trigger,
  returnTo,
  onNavigate,
  onMethodChosen,
}: {
  trigger: string;
  returnTo?: string;
  onNavigate?: () => void;
  onMethodChosen?: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [googleLoading, setGoogleLoading] = useState(false);
  const surface = surfaceOf(location.pathname);
  const target = safeInternalPath(returnTo ?? `${location.pathname}${location.search}`) ?? "/opportunities";

  const handleGoogle = async () => {
    if (googleLoading) return;
    trackWallClick("google", surface, trigger);
    onMethodChosen?.();
    setGoogleLoading(true);
    try {
      await startGoogleSignup(target, "sign_in_prompt");
    } catch (err) {
      logger.error("Google sign-in failed", err);
      setGoogleLoading(false);
      navigate(`/auth?redirect=${encodeURIComponent(target)}`);
    }
  };

  const handleEmail = (mode: "signup" | "signin") => {
    trackWallClick(mode === "signup" ? "email" : "signin", surface, trigger);
    onMethodChosen?.();
    onNavigate?.();
    navigate(`/auth?mode=${mode}&redirect=${encodeURIComponent(target)}`);
  };

  return (
    <>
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
      <p className="mt-1.5 text-meta text-muted-foreground">Free. 10 seconds. No verification.</p>
    </>
  );
}

export function GateBullets({ className }: { className?: string }) {
  return (
    <ul className={className ?? "mt-3 space-y-1.5 text-ui text-foreground"}>
      {GATE_BULLETS.map((b) => (
        <li key={b} className="flex items-start gap-2">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The one sign-up sheet, opened when a signed-out visitor taps something that needs an account (save, application link,
 * reminder, review, Q&A, load more, the 4th map card). Keeps the visitor on the page and returns them here after authenticating.
 * Only ever opens from a tap.
 */
export function SignInPrompt({ open, onOpenChange, action = "continue", heading, trigger, returnTo, onMethodChosen }: SignInPromptProps) {
  const location = useLocation();
  const t = trigger ?? triggerOf(action);

  useEffect(() => {
    if (open) trackWallShown(surfaceOf(location.pathname), t);
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-0 p-6">
        <DialogHeader className="items-start text-left">
          <DialogTitle className="text-h3">{gateHeading(action, heading)}</DialogTitle>
          <DialogDescription className="sr-only">Sign up free to continue.</DialogDescription>
        </DialogHeader>
        <GateBullets />
        <SignUpActions trigger={t} returnTo={returnTo} onNavigate={() => onOpenChange(false)} onMethodChosen={onMethodChosen} />
      </DialogContent>
    </Dialog>
  );
}

export interface GateIntent {
  saveOpportunityId?: string;
  heading?: string;
  /** Funnel label for the admin card (defaults to the action text). */
  trigger?: string;
  /** Finish this once they are signed in and back on the page (see PendingIntentRunner). */
  pending?: Omit<PendingIntent, "at" | "returnTo">;
}

/**
 * Gate auth-only actions in-page. `ensure("save this opportunity")` returns true when the
 * visitor may proceed, otherwise opens the sign-up sheet. Private actions (saving, tracking,
 * opening application links) never need a verified email; only public posts (reviews, Q&A)
 * and purchases check verification, in their own components.
 * Render `gate` once in the component tree.
 */
export function useAccountGate() {
  const { user, isReady } = useAuth();
  const [prompt, setPrompt] = useState<{ action: string; heading?: string; trigger?: string } | null>(null);
  // Held in memory while the sheet is open. Written to storage only when the visitor picks a sign-up method,
  // so dismissing the sheet leaves nothing behind to fire after some later sign-up.
  const stagedRef = useRef<{ saveId?: string; pending?: GateIntent["pending"]; here: string } | null>(null);

  const ensure = useCallback(
    (action: string, intent?: GateIntent): boolean => {
      if (!isReady) return false;
      if (!user) {
        const here = `${window.location.pathname}${window.location.search}`;
        // The save is done for them right after sign-in (see PendingSaveRunner), on both the Google and email paths.
        stagedRef.current = { saveId: intent?.saveOpportunityId, pending: intent?.pending, here };
        setPrompt({ action, heading: intent?.heading, trigger: intent?.trigger });
        return false;
      }
      return true;
    },
    [user, isReady],
  );

  const close = useCallback((open: boolean) => {
    if (!open) setPrompt(null);
  }, []);

  const commitStaged = useCallback(() => {
    const staged = stagedRef.current;
    if (!staged) return;
    if (staged.saveId) rememberPendingSave(staged.saveId, Date.now(), staged.here);
    if (staged.pending) rememberPendingIntent(staged.pending, staged.here);
  }, []);

  const gate = (
    <SignInPrompt
      open={!!prompt}
      onOpenChange={close}
      action={prompt?.action}
      heading={prompt?.heading}
      trigger={prompt?.trigger}
      onMethodChosen={commitStaged}
    />
  );

  return { ensure, gate, user };
}
