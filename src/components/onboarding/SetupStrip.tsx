import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { dismissTip, isDismissed } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";
import { SETUP_STRIP_ID, setupStripEligible } from "./onboardingLogic";

/**
 * Slim line under the nav on signed-in student pages for accounts that never finished setup and still lack a
 * path or a city. "Set up" opens the same dialog as Help > Set up your profile. Dismissal is per account.
 */
export function SetupStrip() {
  const { pathname } = useLocation();
  const { isGuest } = useAuth();
  const { profile, canEdit, userId } = useStudentProfile();
  const { member, loading: memberLoading } = useHospitalMember();
  const { isAdmin, isLoading: adminLoading } = useAdminCheck();
  const [hidden, setHidden] = useState(false);

  const eligible =
    !hidden &&
    !memberLoading &&
    !adminLoading &&
    setupStripEligible({
      pathname,
      isStudent: canEdit && !isGuest && !member && !isAdmin,
      profile,
      dismissed: userId ? isDismissed(userId, SETUP_STRIP_ID) : true,
    });
  if (!eligible) return null;

  return (
    <div role="region" aria-label="Finish setup" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-surface-sunken px-3 py-2">
      <p className="text-ui text-foreground">Set up your path and city so results fit you. 20 seconds.</p>
      <Link to="/dashboard?setup=1" className="link text-ui font-medium" onClick={() => trackFeature("onboarding", "strip_clicked")}>
        Set up
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ml-auto h-7 w-7 shrink-0"
        aria-label="Dismiss the setup reminder"
        onClick={() => {
          if (userId) dismissTip(userId, SETUP_STRIP_ID);
          setHidden(true);
        }}
      >
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

export default SetupStrip;
