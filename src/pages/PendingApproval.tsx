import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHospitalAccount } from "@/hooks/useHospitalAccount";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Clock, XCircle, LogOut } from "lucide-react";
import { SummaryList } from "@/components/layout/SummaryList";
import { SEO } from "@/components/SEO";
import { SUPPORT_EMAIL } from "@/lib/site";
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
          <Skeleton className="mx-auto h-7 w-7 rounded-full" />
          <Skeleton className="mx-auto h-7 w-56" />
          <Skeleton className="mx-auto h-4 w-64" />
          <Skeleton className="h-24 w-full" />
        </div>
      </AuthShell>
    );
  }

  const isRejected = hospitalAccount?.account_status === "rejected";

  return (
    <AuthShell variant="centered" backTo={null}>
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
        <h1 className="font-display text-h2 font-medium text-foreground">
          {isRejected ? "We couldn't approve this account" : "We're checking your account"}
        </h1>
        <p className="mt-2 text-ui text-muted-foreground">
          {isRejected
            ? "Your hospital account wasn't approved."
            : "Someone on our team looks at every new hospital account before it goes live."}
        </p>
      </div>

      <SummaryList
        className="mt-6"
        items={[
          { label: "Organization", value: hospitalAccount?.hospital_name },
          { label: "Contact email", value: hospitalAccount?.contact_email },
          {
            label: "Status",
            value: <Badge variant={isRejected ? "destructive" : "warning"}>{isRejected ? "Not approved" : "Waiting for review"}</Badge>,
          },
        ]}
      />

      {isRejected && hospitalAccount?.admin_note && (
        <div className="mt-4 border-l-4 border-destructive bg-destructive-soft py-3 pl-4 pr-3 text-ui">
          <p className="mb-1 font-semibold text-foreground">Note from our team</p>
          <p className="text-foreground">{hospitalAccount.admin_note}</p>
        </div>
      )}

      <p className="mt-4 text-center text-ui text-muted-foreground">
        {isRejected ? (
          <>
            If you think this is a mistake, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="link">
              {SUPPORT_EMAIL}
            </a>
            .
          </>
        ) : (
          "It usually takes a day or two. We'll email you as soon as it's done."
        )}
      </p>

      <Button
        variant="outline"
        className="mt-6 w-full"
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
