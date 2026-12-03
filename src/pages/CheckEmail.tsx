import { safeInternalPath } from "@/lib/safeRedirect";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCw } from "lucide-react";
import { Callout } from "@/components/layout/Callout";
import { toast } from "sonner";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";
import { sendVerificationEmail } from "@/lib/email/sendVerification";
import { cn } from "@/lib/utils";

type Status = "sent" | "paused" | "failed" | "unknown";

const CheckEmail = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const emailParam = searchParams.get("email") || "";
  const userIdParam = searchParams.get("uid") || "";
  const fullNameParam = searchParams.get("name") || "User";
  const rawRedirect = searchParams.get("redirect");
  const redirectTo = safeInternalPath(rawRedirect);

  const email = emailParam || user?.email || "";
  const userId = userIdParam || user?.id || "";
  const fullName = fullNameParam || (user?.user_metadata?.full_name as string) || "User";

  const [resendLoading, setResendLoading] = useState(false);
  // How the sign-up send went: sent, paused (sending is off for everyone) or failed. Missing means we don't know.
  const [status, setStatus] = useState<Status>(() => {
    const s = searchParams.get("status");
    return s === "sent" || s === "paused" || s === "failed" ? s : "unknown";
  });

  useEffect(() => {
    if (!user && !userIdParam && !emailParam) {
      navigate("/auth");
    }
  }, [user, userIdParam, emailParam, navigate]);

  const handleResendVerification = async () => {
    if (!userId || !email) {
      toast.error("Missing user information. Please try signing up again.");
      return;
    }

    setResendLoading(true);
    const outcome = await sendVerificationEmail({ userId, email, fullName });
    setResendLoading(false);
    if (outcome === "sent") {
      setStatus("sent");
      toast.success("Sent. Check your inbox in a minute or two.");
    } else if (outcome === "already") {
      toast.success("Your email is already confirmed.");
    } else if (outcome === "paused") {
      setStatus("paused");
    } else {
      toast.error("Couldn't send the email. Try again in a moment.");
    }
  };

  const sent = status === "sent";
  const paused = status === "paused";
  const emailLabel = email ? <span className="font-medium text-foreground">{email}</span> : null;

  return (
    <AuthShell variant="centered">
      <SEO title="Check your email" path="/check-email" noindex />
      <AuthStatusIcon>
        <Mail className="h-6 w-6" aria-hidden />
      </AuthStatusIcon>
      <div className="text-center">
        <h1 className="font-display text-h2 font-medium text-foreground">
          {sent || status === "unknown" ? "Check your email" : "Account created"}
        </h1>
        <p className="mt-2 text-ui text-muted-foreground">
          {sent && <>We sent a verification link to {emailLabel ?? "your inbox"}.</>}
          {status === "unknown" && <>Confirm {emailLabel ?? "your email"} with the link in the email we sent. You can also send a new one.</>}
          {paused && "Email sending is paused. Your account works. We'll send it when it's back."}
          {status === "failed" && "We couldn't send the confirmation email yet. Your account works; you can resend it from Settings."}
        </p>
      </div>

      <Callout className="mt-6 text-left text-ui">
        You can use everything now. Confirming your email matters for posting reviews, buying Premium, and getting reminder or summary emails.
      </Callout>

      <div className="mt-6 space-y-2">
        <Button onClick={() => navigate(redirectTo || "/dashboard")} className="w-full">
          {redirectTo ? "Continue to application" : "Continue to dashboard"}
        </Button>
        {!paused && (
          <Button variant="outline" className="w-full" onClick={handleResendVerification} disabled={resendLoading || !userId}>
            <RefreshCw className={cn("mr-2 h-4 w-4", resendLoading && "animate-spin")} aria-hidden />
            {resendLoading ? "Sending…" : status === "failed" ? "Try sending again" : "Resend verification email"}
          </Button>
        )}
      </div>
      {sent && (
        <p className="mt-4 text-center text-meta text-muted-foreground">
          Not there after a few minutes? Check spam and promotions.
        </p>
      )}
    </AuthShell>
  );
};

export default CheckEmail;
