import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";

type Status = "loading" | "success" | "error";

export default function GoogleAuthCallback() {
  const navigate = useNavigate();
  const ran = useRef(false);
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const params = new URLSearchParams(window.location.search);
    const returnPath = sessionStorage.getItem("gmail_oauth_return_path") || "/hospital-dashboard/settings";
    sessionStorage.removeItem("gmail_oauth_return_path");

    const errorParam = params.get("error");
    if (errorParam) {
      setStatus("error");
      setMessage(errorParam);
      setTimeout(() => navigate(returnPath), 3000);
      return;
    }

    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) {
      setStatus("error");
      setMessage("Missing authorization code or state parameter.");
      return;
    }

    (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (!accessToken) {
          navigate("/auth");
          return;
        }

        const { data, error } = await supabase.functions.invoke("gmail-oauth-callback", {
          body: { code, state },
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (error || !data?.success) {
          setStatus("error");
          setMessage(data?.error || error?.message || "Failed to connect Gmail.");
          setTimeout(() => navigate(returnPath), 4000);
          return;
        }

        setStatus("success");
        setMessage(`Gmail connected: ${data.gmail_email}`);
        setTimeout(() => navigate(returnPath), 2000);
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Unexpected error");
        setTimeout(() => navigate(returnPath), 4000);
      }
    })();
  }, [navigate]);

  return (
    <AuthShell variant="centered" backTo={null}>
      <SEO title="Connecting Gmail" path="/auth/google/callback" noindex />
      <div role="status" aria-live="polite" className="text-center">
        {status === "loading" && (
          <>
            <AuthStatusIcon>
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            </AuthStatusIcon>
            <p className="font-medium text-foreground">Connecting Gmail…</p>
          </>
        )}
        {status === "success" && (
          <>
            <AuthStatusIcon tone="success">
              <CheckCircle2 className="h-6 w-6" aria-hidden />
            </AuthStatusIcon>
            <p className="font-medium text-foreground">{message}</p>
            <p className="mt-1 text-sm text-muted-foreground">Taking you back…</p>
          </>
        )}
        {status === "error" && (
          <>
            <AuthStatusIcon tone="destructive">
              <XCircle className="h-6 w-6" aria-hidden />
            </AuthStatusIcon>
            <p className="font-medium text-destructive">{message}</p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
