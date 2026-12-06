import { useState, useEffect, useRef } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { invokeFunctionWithCSRF } from "@/lib/api/interceptor";
import { getCSRFToken } from "@/lib/csrf";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Lock, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";
import { FieldError, PasswordInput } from "@/components/auth/PasswordInput";
import PasswordRequirements from "@/components/auth/PasswordRequirements";
import { logger } from "@/lib/logger";
import { validatePasswordStrength } from "@/lib/inputValidation";

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token");
  
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [linkDead, setLinkDead] = useState(false);
  const submittingRef = useRef(false);

  // Warm CSRF cookie before submit (reset-password edge function requires X-CSRF-Token).
  useEffect(() => {
    if (token) void getCSRFToken();
  }, [token]);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    
    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.valid) {
      setFormError(passwordValidation.error || "Password needs at least 8 characters with both letters and numbers.");
      return;
    }

    if (password !== confirmPassword) {
      setFormError("Passwords don't match.");
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    try {
      const { data, error } = await invokeFunctionWithCSRF("reset-password", {
        body: { token, newPassword: password },
      });

      if (error) throw new Error(error.message);
      if (
        data &&
        typeof data === "object" &&
        "error" in data &&
        data.error
      ) {
        throw new Error(String(data.error));
      }

      setStatus("success");
      toast.success("Password updated. You can sign in with it now.");
    } catch (error: unknown) {
      logger.error("Error resetting password", error);
      setStatus("error");
      setLinkDead(/expired|invalid/i.test(error instanceof Error ? error.message : ""));
      const errMsg = error instanceof Error ? error.message : "";
      const displayMessage = errMsg.includes("expired") || errMsg.includes("invalid")
        ? "This reset link is invalid, already used, or has expired. Send yourself a new one."
        : errMsg.includes("password") || errMsg.includes("length") || errMsg.includes("character") || errMsg.includes("letter") || errMsg.includes("number") || errMsg.includes("digit")
        ? "Password needs at least 8 characters with both letters and numbers."
        : "Failed to reset password. Try again in a moment.";
      setErrorMessage(displayMessage);
      toast.error(displayMessage);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const seo = <SEO title="Set a new password" path="/reset-password" noindex />;

  // No token provided
  if (!token) {
    return (
      <AuthShell variant="centered" backTo={{ to: "/auth", label: "Sign in" }}>
        {seo}
        <AuthStatusIcon tone="destructive">
          <XCircle className="h-6 w-6" aria-hidden />
        </AuthStatusIcon>
        <div className="text-center">
          <h1 className="font-display text-h2 font-medium text-foreground">Invalid reset link</h1>
          <p className="mt-2 text-ui text-muted-foreground">This password reset link is invalid or has expired.</p>
        </div>
        <Button asChild className="mt-6 w-full">
          <Link to="/auth?view=forgot">Send a new reset link</Link>
        </Button>
        <Button asChild variant="ghost" className="mt-2 w-full">
          <Link to="/auth">Back to sign in</Link>
        </Button>
      </AuthShell>
    );
  }

  if (status === "success") {
    return (
      <AuthShell variant="centered" backTo={null}>
        {seo}
        <AuthStatusIcon tone="success">
          <CheckCircle className="h-6 w-6" aria-hidden />
        </AuthStatusIcon>
        <div className="text-center">
          <h1 className="font-display text-h2 font-medium text-foreground">Password updated</h1>
          <p className="mt-2 text-ui text-muted-foreground">You can now sign in with your new password.</p>
        </div>
        <Button onClick={() => navigate("/auth")} className="mt-6 w-full">
          Sign in
        </Button>
      </AuthShell>
    );
  }

  if (status === "error") {
    return (
      <AuthShell variant="centered" backTo={{ to: "/auth", label: "Sign in" }}>
        {seo}
        <AuthStatusIcon tone="destructive">
          <XCircle className="h-6 w-6" aria-hidden />
        </AuthStatusIcon>
        <div className="text-center">
          <h1 className="font-display text-h2 font-medium text-foreground">Couldn't reset password</h1>
          <p className="mt-2 text-ui text-muted-foreground">{errorMessage}</p>
        </div>
        <div className="mt-6 space-y-2">
          {linkDead ? (
            <Button asChild className="w-full">
              <Link to="/auth?view=forgot">Send a new reset link</Link>
            </Button>
          ) : (
            <Button
              onClick={() => {
                setStatus("idle");
                setErrorMessage("");
              }}
              className="w-full"
            >
              Try again
            </Button>
          )}
          <Button asChild variant="ghost" className="w-full">
            <Link to="/auth">Back to sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell variant="centered" backTo={{ to: "/auth", label: "Sign in" }}>
      {seo}
      <AuthStatusIcon>
        <Lock className="h-6 w-6" aria-hidden />
      </AuthStatusIcon>
      <div className="text-center">
        <h1 className="font-display text-h2 font-medium text-foreground">Set a new password</h1>
        <p className="mt-2 text-ui text-muted-foreground">Use at least 8 characters with a letter and a number.</p>
      </div>

      <form onSubmit={handleResetPassword} className="mt-6 space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFormError("");
            }}
            required
            disabled={loading}
            autoFocus
          />
          <PasswordRequirements password={password} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <PasswordInput
            id="confirm-password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setFormError("");
            }}
            onBlur={() => {
              if (confirmPassword && password !== confirmPassword) setFormError("Passwords don't match.");
            }}
            required
            disabled={loading}
            aria-invalid={!!formError}
            aria-describedby={formError ? "reset-form-error" : undefined}
          />
          <FieldError id="reset-form-error" message={formError} />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {loading ? "Saving…" : "Update password"}
        </Button>
      </form>
    </AuthShell>
  );
};

export default ResetPassword;
