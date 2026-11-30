import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHospitalAccount } from "@/hooks/useHospitalAccount";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Clock, XCircle, LogOut, Building2, Mail } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthShell, AuthStatusIcon } from "@/components/auth/AuthShell";

export default function PendingApproval() {
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const { hospitalAccount, isLoading: hospitalLoading } = useHospitalAccount();

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
      return;
    }
    if (!hospitalLoading && !hospitalAccount) {
      navigate("/dashboard");
      return;
    }
    if (!hospitalLoading && hospitalAccount?.account_status === "approved") {
      navigate("/hospital-dashboard");
      return;
    }
  }, [authLoading, user, hospitalLoading, hospitalAccount, navigate]);

  if (authLoading || hospitalLoading) {
    return (
      <AuthShell variant="centered" backTo={null}>
        <div role="status" aria-label="Loading account status" className="space-y-4">
          <Skeleton className="mx-auto h-14 w-14 rounded-2xl" />
          <Skeleton className="mx-auto h-7 w-56" />
          <Skeleton className="mx-auto h-4 w-64" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </AuthShell>
    );
  }

  const isRejected = hospitalAccount?.account_status === "rejected";

  return (
    <AuthShell variant="centered" backTo={null} className="max-w-lg">
      <SEO title={isRejected ? "Account not approved" : "Pending approval"} path="/pending-approval" noindex />
      {isRejected ? (
        <AuthStatusIcon tone="destructive">
          <XCircle className="h-6 w-6" aria-hidden />
        </AuthStatusIcon>
      ) : (
        <AuthStatusIcon tone="warning">
          <Clock className="h-6 w-6" aria-hidden />
        </AuthStatusIcon>
      )}
      <div className="text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight">
          {isRejected ? "Account not approved" : "Pending approval"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {isRejected
            ? "Your hospital account application was not approved."
            : "Your hospital account is waiting for review by our team."}
        </p>
      </div>

      <dl className="mt-6 space-y-2.5 rounded-xl border border-border bg-surface-raised/50 p-4 text-sm">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden />
          <dt className="sr-only">Organization</dt>
          <dd className="font-medium text-foreground">{hospitalAccount?.hospital_name}</dd>
        </div>
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-muted-foreground" aria-hidden />
          <dt className="sr-only">Contact email</dt>
          <dd className="text-muted-foreground">{hospitalAccount?.contact_email}</dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="text-xs text-muted-foreground">Status</dt>
          <dd>
            <Badge variant={isRejected ? "destructive" : "warning"}>{isRejected ? "Rejected" : "Pending review"}</Badge>
          </dd>
        </div>
      </dl>

      {isRejected && hospitalAccount?.admin_note && (
        <div className="mt-4 rounded-xl border border-destructive/25 bg-destructive/10 p-4">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-destructive">Note from our team</p>
          <p className="text-sm text-foreground">{hospitalAccount.admin_note}</p>
        </div>
      )}

      <p className="mt-5 text-center text-sm text-muted-foreground">
        {isRejected ? (
          <>
            If you think this is a mistake, email{" "}
            <a href="mailto:support@clinicalhours.org" className="text-brand-soft hover:underline">
              support@clinicalhours.org
            </a>
            .
          </>
        ) : (
          "We review every new organization to keep listings accurate for students. You'll get an email once your account is reviewed."
        )}
      </p>

      <Button
        variant="outline"
        className="mt-6 h-11 w-full"
        onClick={async () => {
          await signOut();
          navigate("/auth");
        }}
      >
        <LogOut className="mr-2 h-4 w-4" aria-hidden />
        Sign out
      </Button>
    </AuthShell>
  );
}
