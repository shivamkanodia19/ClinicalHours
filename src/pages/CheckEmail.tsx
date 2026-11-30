import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCw } from "lucide-react";
import { Callout } from "@/components/layout/Callout";
import { toast } from "sonner";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";
import { cn } from "@/lib/utils";

const CheckEmail = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const emailParam = searchParams.get("email") || "";
  const userIdParam = searchParams.get("uid") || "";
  const fullNameParam = searchParams.get("name") || "User";
  const rawRedirect = searchParams.get("redirect");
  const redirectTo = rawRedirect?.startsWith('/') ? rawRedirect : null;

  const email = emailParam || user?.email || "";
  const userId = userIdParam || user?.id || "";
  const fullName = fullNameParam || (user?.user_metadata?.full_name as string) || "User";

  const [resendLoading, setResendLoading] = useState(false);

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
    try {
      const { error } = await supabase.functions.invoke("send-verification-email", {
        body: {
          userId,
          email,
          fullName,
          origin: window.location.origin,
        },
      });

      if (error) {
        throw error;
      }
      
      toast.success("Sent. Check your inbox in a minute or two.");
    } catch (error) {
      console.error("Failed to resend verification email:", error);
      toast.error("Failed to send verification email. Try again in a moment.");
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <AuthShell variant="centered">
      <SEO title="Check your email" path="/check-email" noindex />
      <AuthStatusIcon>
        <Mail className="h-6 w-6" aria-hidden />
      </AuthStatusIcon>
      <div className="text-center">
        <h1 className="font-display text-h2 font-medium text-foreground">Check your email</h1>
        <p className="mt-2 text-ui text-muted-foreground">
          We sent a verification link to{" "}
          {email ? <span className="font-medium text-foreground">{email}</span> : "your inbox"}.
        </p>
      </div>

      <Callout variant="warning" className="mt-6 text-left text-ui">
        Click the link within 24 hours or we delete the account. You can keep using the site until then.
      </Callout>

      <div className="mt-6 space-y-2">
        <Button onClick={() => navigate(redirectTo || "/dashboard")} className="w-full">
          {redirectTo ? "Continue to application" : "Continue to dashboard"}
        </Button>
        <Button
          variant="outline"
          className="w-full"
          onClick={handleResendVerification}
          disabled={resendLoading || !userId}
        >
          <RefreshCw className={cn("mr-2 h-4 w-4", resendLoading && "animate-spin")} aria-hidden />
          {resendLoading ? "Sending…" : "Resend verification email"}
        </Button>
      </div>
      <p className="mt-4 text-center text-meta text-muted-foreground">
        Not there after a few minutes? Check spam and promotions.
      </p>
    </AuthShell>
  );
};

export default CheckEmail;
