import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { HeardAboutField } from "@/components/feedback/HeardAboutField";
import { useAuth } from "@/hooks/useAuth";
import { useAdminCheck } from "@/hooks/useAdminCheck";
import { useHospitalMember } from "@/hooks/useHospitalMember";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { isTourRunning } from "@/components/tour/useProductTour";
import { readTourFlag, tourPromptEligible, tourStorageKey } from "@/components/tour/tourLogic";
import { dismissTip, isDismissed } from "@/lib/deviceKeys";
import { EMPTY_HEARD, decodeHeard, encodeHeard, type HeardValue } from "@/lib/heardAbout";
import { trackFeature } from "@/lib/tracking";
import { ASK_VISIBLE_DELAY_MS, HEARD_POPUP_ID, shouldAskExisting } from "./heardAboutLogic";

const anotherDialogOpen = (): boolean => isTourRunning() || !!document.querySelector('[role="dialog"], [role="alertdialog"]');

interface Props {
  /** The dashboard has loaded and no other prompt (setup, start card, shifts, import popup) is showing. */
  quiet: boolean;
  /** The setup prompt is up. */
  setupVisible: boolean;
}

/**
 * One small question for existing students who never said how they found us. Shown at most once per account: the mark is written the
 * moment the dialog opens (so a reload cannot bring it back), in the dismissed-tips store, so only Settings > Help > "Show dismissed
 * tips again" resets it. It is the lowest-priority prompt on the dashboard: it waits for a visit where nothing else is showing,
 * and for the page to be visible for about two seconds.
 */
export function HeardAboutPopup({ quiet, setupVisible }: Props) {
  const { user, isGuest } = useAuth();
  const { profile, canEdit, userId, update } = useStudentProfile();
  const { pathname } = useLocation();
  const { member, loading: memberLoading } = useHospitalMember();
  const { isAdmin, isLoading: adminLoading } = useAdminCheck();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<HeardValue>(EMPTY_HEARD);
  const [saving, setSaving] = useState(false);
  const closed = useRef(false);

  const isStudent = canEdit && !isGuest && !member && !isAdmin && !memberLoading && !adminLoading;
  // The tour prompt line (new accounts only) counts as another prompt while it is on the page.
  const tourPromptUp = tourPromptEligible({
    pathname,
    signedIn: canEdit,
    isGuest,
    accountCreatedAt: user?.created_at,
    storageFlag: readTourFlag(tourStorageKey(userId, isGuest)),
    serverDone: profile?.dashboard_tutorial_complete,
    dialogOpen: false,
  });
  const profileLoaded = !!profile;
  const heardAbout = profile?.heard_about;
  const eligible =
    !open &&
    shouldAskExisting({
      isStudent,
      profileLoaded,
      heardAbout,
      accountCreatedAt: user?.created_at,
      shown: !!userId && isDismissed(userId, HEARD_POPUP_ID),
      otherPromptActive: !quiet || setupVisible || tourPromptUp,
      dialogOpen: false,
    });

  useEffect(() => {
    if (!eligible || !userId) return;
    let timer: number | undefined;
    const arm = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = window.setTimeout(function attempt() {
        if (anotherDialogOpen()) {
          timer = window.setTimeout(attempt, 1000);
          return;
        }
        dismissTip(userId, HEARD_POPUP_ID);
        closed.current = false;
        setValue(EMPTY_HEARD);
        setOpen(true);
        trackFeature("profile", "heard_popup_shown");
      }, ASK_VISIBLE_DELAY_MS);
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [eligible, userId]);

  const dismiss = () => {
    if (closed.current) return;
    closed.current = true;
    setOpen(false);
    trackFeature("profile", "heard_popup_dismissed");
  };

  const send = async () => {
    const encoded = encodeHeard(value);
    if (!encoded || saving || closed.current) return;
    setSaving(true);
    const ok = await update({ heard_about: encoded, heard_about_at: new Date().toISOString() });
    setSaving(false);
    if (!ok) return; // update() already toasted; keep the dialog so they can retry or choose Not now
    closed.current = true;
    setOpen(false);
    trackFeature("profile", "heard_popup_answered", { category: decodeHeard(encoded).key });
    toast.success("Thanks, that helps.");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && dismiss()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Quick question</DialogTitle>
          <DialogDescription>How did you hear about ClinicalHours?</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="heard-popup-select" className="sr-only">
            How did you hear about ClinicalHours?
          </Label>
          <HeardAboutField id="heard-popup-select" value={value} onChange={setValue} />
        </div>
        <p className="text-meta text-muted-foreground">It helps us reach more students. One question, that's it.</p>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={dismiss}>
            Not now
          </Button>
          <Button type="button" onClick={() => void send()} disabled={!value.key || saving}>
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default HeardAboutPopup;
