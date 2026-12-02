import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2, Mail } from "lucide-react";
import { logger } from "@/lib/logger";
import { trackEmailVerified } from "@/lib/tracking";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";
import { SUPPORT_EMAIL } from "@/lib/site";

const VerifyEmail = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  
  const [status, setStatus] = useState<"loading" | "success" | "error" | "already_verified">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [email, setEmail] = useState("");
  const ranRef = useRef(false);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setErrorMessage("No verification token provided");
      return;
    }

    // Tokens are single-use: never verify twice (StrictMode double effects).
    if (ranRef.current) return;
    ranRef.current = true;
    verifyEmail();
  }, [token]);

  const verifyEmail = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("verify-email", {
        body: { token },
      });

      // Handle the response - edge functions may return errors in the data object
      // even when the HTTP response is technically successful
      if (error) {
        // Check if error contains useful message from edge function
        const errorMsg = error.message || "Verification failed";
        
        // Parse edge function error messages
        if (errorMsg.includes("already verified") || errorMsg.includes("alreadyVerified")) {
          setStatus("already_verified");
          return;
        }
        
        throw new Error(errorMsg);
      }

      // Check for error in data payload (edge function returned 4xx)
      if (data?.error) {
        if (data.alreadyVerified) {
          setStatus("already_verified");
        } else {
          setStatus("error");
          setErrorMessage(data.error);
        }
        return;
      }

      setEmail(data?.email || "");
      setStatus("success");
      trackEmailVerified();
    } catch (error: unknown) {
      logger.error("Verification error", error);
      
      // Extract meaningful error message
      let message = "Failed to verify email. Try again in a moment.";
      if (error instanceof Error) {
        // Clean up edge function error messages
        const rawMessage = error.message;
        if (rawMessage.includes("expired")) {
          message = "This verification link has expired. Please request a new one from the sign-up page.";
        } else if (rawMessage.includes("Invalid")) {
          message = "This verification link is invalid. Please request a new verification email.";
        } else if (rawMessage.includes("non-2xx")) {
          // Edge function returned an error - try to extract the actual message
          message = "Verification failed. The link may be expired or invalid.";
        } else {
          message = rawMessage;
        }
      }
      
      setStatus("error");
      setErrorMessage(message);
    }
  };

  const copy = {
    loading: { title: "Verifying your email", body: "This only takes a moment." },
    success: { title: "Email verified", body: "Your account is fully set up. Thanks for confirming." },
    already_verified: { title: "Already verified", body: "Your email address was verified earlier. You're all set." },
    error: { title: "We couldn't verify your email", body: errorMessage },
  }[status];

  return (
    <AuthShell variant="centered">
      <SEO title="Verify email" path="/verify-email" noindex />
      <div className="text-center" aria-live="polite">
        {status === "loading" ? (
          <AuthStatusIcon>
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          </AuthStatusIcon>
        ) : status === "error" ? (
          <AuthStatusIcon tone="destructive">
            <XCircle className="h-6 w-6" aria-hidden />
          </AuthStatusIcon>
        ) : (
          <AuthStatusIcon tone="success">
            <CheckCircle2 className="h-6 w-6" aria-hidden />
          </AuthStatusIcon>
        )}
        <h1 className="font-display text-h2 font-medium text-foreground">{copy.title}</h1>
        <p className="mt-2 text-ui text-muted-foreground">{copy.body}</p>
        {status === "success" && email && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-ui text-muted-foreground">
            <Mail className="h-4 w-4" aria-hidden /> {email}
          </p>
        )}
      </div>

      {status !== "loading" && (
        <div className="mt-6 space-y-2">
          {status === "error" ? (
            <>
              <Button onClick={() => navigate(user ? "/settings?tab=notifications" : "/auth")} className="w-full">
                {user ? "Resend from settings" : "Back to sign in"}
              </Button>
              <p className="pt-1 text-center text-meta text-muted-foreground">
                Need help? Email{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="link">
                  {SUPPORT_EMAIL}
                </a>
              </p>
            </>
          ) : (
            <Button onClick={() => navigate(user ? "/dashboard" : "/auth")} className="w-full">
              {user ? "Go to dashboard" : "Sign in"}
            </Button>
          )}
        </div>
      )}
    </AuthShell>
  );
};

export default VerifyEmail;
