import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Building2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuthField, FieldErrors, HospitalOption } from "./types";
import { FieldError, PasswordInput } from "./PasswordInput";
import HospitalSignupSearch from "./HospitalSignupSearch";
import PasswordRequirements from "./PasswordRequirements";

interface SignUpFormProps {
  // Form field values
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  fullName: string;
  onFullNameChange: (value: string) => void;
  phone: string;
  onPhoneChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  emailOptIn: boolean;
  onEmailOptInChange: (value: boolean) => void;
  emailPreFilled: boolean;
  onEmailPreFilledChange: (value: boolean) => void;

  // Hospital signup
  isHospitalSignup: boolean;
  onIsHospitalSignupChange: (value: boolean) => void;
  selectedOpportunity: HospitalOption | null;
  hospitalSearchQuery: string;
  onHospitalSearchQueryChange: (value: string) => void;
  hospitalSearchResults: HospitalOption[];
  hospitalSearchLoading: boolean;
  showSearchResults: boolean;
  onShowSearchResults: (show: boolean) => void;
  debouncedHospitalSearch: string;
  onHospitalSelect: (hospital: HospitalOption) => void;
  onHospitalClear: () => void;

  // Submission
  loading: boolean;
  googleLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;

  // Inline validation
  fieldErrors?: FieldErrors;
  onFieldBlur?: (field: AuthField) => void;
}

const SignUpForm = ({
  email,
  onEmailChange,
  password,
  onPasswordChange,
  fullName,
  onFullNameChange,
  phone,
  onPhoneChange,
  showPassword,
  onToggleShowPassword,
  emailOptIn,
  onEmailOptInChange,
  emailPreFilled,
  onEmailPreFilledChange,
  isHospitalSignup,
  onIsHospitalSignupChange,
  selectedOpportunity,
  hospitalSearchQuery,
  onHospitalSearchQueryChange,
  hospitalSearchResults,
  hospitalSearchLoading,
  showSearchResults,
  onShowSearchResults,
  debouncedHospitalSearch,
  onHospitalSelect,
  onHospitalClear,
  loading,
  googleLoading,
  onSubmit,
  fieldErrors = {},
  onFieldBlur,
}: SignUpFormProps) => {
  const disabled = loading || googleLoading;
  const describe = (field: AuthField) => (fieldErrors[field] ? `signup-${field}-error` : undefined);

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {/* Hospital toggle */}
      <div className="flex items-center gap-3 rounded-[0.625rem] border border-border bg-surface/60 p-3">
        <Checkbox
          id="hospital-toggle"
          checked={isHospitalSignup}
          onCheckedChange={(checked) => onIsHospitalSignupChange(checked === true)}
          disabled={disabled}
        />
        <Label
          htmlFor="hospital-toggle"
          className="text-sm font-medium cursor-pointer flex items-center gap-2"
        >
          <Building2 className="h-4 w-4 text-muted-foreground" />
          I'm registering as a hospital / clinical site
        </Label>
      </div>

      {/* Hospital search — select from opportunities */}
      {isHospitalSignup && (
        <HospitalSignupSearch
          hospitalSearchQuery={hospitalSearchQuery}
          onSearchQueryChange={onHospitalSearchQueryChange}
          hospitalSearchResults={hospitalSearchResults}
          hospitalSearchLoading={hospitalSearchLoading}
          showSearchResults={showSearchResults}
          onShowSearchResults={onShowSearchResults}
          selectedOpportunity={selectedOpportunity}
          debouncedHospitalSearch={debouncedHospitalSearch}
          onSelect={onHospitalSelect}
          onClear={onHospitalClear}
          disabled={disabled}
        />
      )}

      <div className="space-y-2">
        <Label htmlFor="signup-name">
          {isHospitalSignup ? "Contact Person Name" : "Full Name"}
        </Label>
        <Input
          id="signup-name"
          type="text"
          placeholder={isHospitalSignup ? "Dr. Jane Smith" : "Alex Rivera"}
          value={fullName}
          onChange={(e) => onFullNameChange(e.target.value)}
          onBlur={() => onFieldBlur?.("fullName")}
          autoComplete="name"
          required
          disabled={disabled}
          aria-invalid={!!fieldErrors.fullName}
          aria-describedby={describe("fullName")}
          className={cn("h-11", fieldErrors.fullName && "border-destructive/60")}
        />
        <FieldError id="signup-fullName-error" message={fieldErrors.fullName} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="signup-email">Email</Label>
        <Input
          id="signup-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@university.edu"
          value={email}
          onChange={(e) => {
            onEmailChange(e.target.value);
            if (emailPreFilled) onEmailPreFilledChange(false);
          }}
          onBlur={() => onFieldBlur?.("email")}
          required
          disabled={disabled}
          aria-invalid={!!fieldErrors.email}
          aria-describedby={describe("email")}
          className={cn("h-11", fieldErrors.email && "border-destructive/60")}
        />
        <FieldError id="signup-email-error" message={fieldErrors.email} />
        {emailPreFilled && <p className="text-xs text-success">Email pre-filled from your hospital page</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="signup-phone">
          Phone Number <span className="text-muted-foreground text-xs">(optional)</span>
        </Label>
        <Input
          id="signup-phone"
          type="tel"
          placeholder="(555) 123-4567"
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          onBlur={() => onFieldBlur?.("phone")}
          autoComplete="tel"
          disabled={disabled}
          aria-invalid={!!fieldErrors.phone}
          aria-describedby={describe("phone")}
          className={cn("h-11", fieldErrors.phone && "border-destructive/60")}
        />
        <FieldError id="signup-phone-error" message={fieldErrors.phone} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="signup-password">Password</Label>
        <PasswordInput
          id="signup-password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => onPasswordChange(e.target.value)}
          onBlur={() => onFieldBlur?.("password")}
          visible={showPassword}
          onToggleVisible={onToggleShowPassword}
          required
          disabled={disabled}
          aria-invalid={!!fieldErrors.password}
          aria-describedby={describe("password")}
          className={cn(fieldErrors.password && "border-destructive/60")}
        />
        <FieldError id="signup-password-error" message={fieldErrors.password} />
        <PasswordRequirements password={password} />
      </div>
      <div className="flex items-start space-x-3 pt-1">
        <Checkbox
          id="email-opt-in"
          checked={emailOptIn}
          onCheckedChange={(checked) => onEmailOptInChange(checked === true)}
          disabled={disabled}
          className="mt-0.5"
        />
        <Label
          htmlFor="email-opt-in"
          className="text-sm font-normal text-muted-foreground cursor-pointer leading-tight"
        >
          Send me updates about new clinical opportunities
        </Label>
      </div>
      <Button
        type="submit"
        className="h-11 w-full text-[15px]"
        disabled={disabled || (isHospitalSignup && !selectedOpportunity)}
      >
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
        {loading ? "Creating account…" : isHospitalSignup ? "Register hospital" : "Create free account"}
      </Button>

      {isHospitalSignup && (
        <p className="text-xs text-muted-foreground text-center">
          Hospital accounts require admin approval before access is granted.
        </p>
      )}

      <p className="text-xs text-muted-foreground text-center mt-3">
        By signing up, you agree to our{" "}
        <Link to="/terms" className="text-brand-soft hover:underline">
          Terms
        </Link>{" "}
        and{" "}
        <Link to="/privacy" className="text-brand-soft hover:underline">
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
};

export default SignUpForm;
