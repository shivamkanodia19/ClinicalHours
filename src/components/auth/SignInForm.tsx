import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FieldError, PasswordInput } from "./PasswordInput";
import type { AuthField, FieldErrors } from "./types";

interface SignInFormProps {
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  rememberMe: boolean;
  onRememberMeChange: (value: boolean) => void;
  loading: boolean;
  googleLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onForgotPassword: () => void;
  authError?: string;
  fieldErrors?: FieldErrors;
  onFieldBlur?: (field: AuthField) => void;
}

const SignInForm = ({
  email,
  onEmailChange,
  password,
  onPasswordChange,
  showPassword,
  onToggleShowPassword,
  rememberMe,
  onRememberMeChange,
  loading,
  googleLoading,
  onSubmit,
  onForgotPassword,
  authError,
  fieldErrors = {},
  onFieldBlur,
}: SignInFormProps) => {
  const disabled = loading || googleLoading;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {authError && (
        <div
          role="alert"
          className="rounded-[0.625rem] border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
        >
          {authError}
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="signin-email">Email</Label>
        <Input
          id="signin-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@university.edu"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          onBlur={() => onFieldBlur?.("email")}
          required
          disabled={disabled}
          aria-invalid={!!fieldErrors.email}
          aria-describedby={fieldErrors.email ? "signin-email-error" : undefined}
          className={cn("h-11", fieldErrors.email && "border-destructive/60")}
        />
        <FieldError id="signin-email-error" message={fieldErrors.email} />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="signin-password">Password</Label>
          <button
            type="button"
            onClick={onForgotPassword}
            className="rounded text-[13px] font-medium text-brand-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Forgot password?
          </button>
        </div>
        <PasswordInput
          id="signin-password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(e) => onPasswordChange(e.target.value)}
          visible={showPassword}
          onToggleVisible={onToggleShowPassword}
          required
          disabled={disabled}
          aria-invalid={!!fieldErrors.password}
          aria-describedby={fieldErrors.password ? "signin-password-error" : undefined}
          className={cn(fieldErrors.password && "border-destructive/60")}
        />
        <FieldError id="signin-password-error" message={fieldErrors.password} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id="remember-me"
          checked={rememberMe}
          onCheckedChange={(checked) => onRememberMeChange(checked === true)}
          disabled={disabled}
        />
        <Label htmlFor="remember-me" className="cursor-pointer text-sm font-normal text-muted-foreground">
          Keep me signed in
        </Label>
      </div>
      <Button type="submit" className="h-11 w-full text-[15px]" disabled={disabled}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
        {loading ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
};

export default SignInForm;
