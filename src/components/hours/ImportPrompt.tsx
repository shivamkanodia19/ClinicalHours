import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { dismissTip, isDismissed } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";

export const IMPORT_POPUP_ID = "import-popup";

interface Props {
  /** Saved a place, logged no hours, setup card not up, data loaded. The page decides. */
  eligible: boolean;
  savedCount: number;
  onImport: () => void;
}

/**
 * One dismissible dialog, shown once per account on the dashboard: "Bring in the hours you've already done".
 * It is marked as seen the moment it appears, so it never returns on its own. Settings > Help > "Show dismissed tips
 * again" clears the mark (it lives with the other dismissed tips).
 */
export function ImportPrompt({ eligible, savedCount, onImport }: Props) {
  const { userId } = useStudentProfile();
  const [open, setOpen] = useState(false);
  const answered = useRef(false);

  useEffect(() => {
    if (!eligible || !userId || open || isDismissed(userId, IMPORT_POPUP_ID)) return;
    const t = window.setTimeout(() => {
      dismissTip(userId, IMPORT_POPUP_ID);
      answered.current = false;
      setOpen(true);
      trackFeature("hours", "import_popup_shown", { saved: savedCount });
    }, 900);
    return () => window.clearTimeout(t);
  }, [eligible, userId, open, savedCount]);

  const leave = (accepted: boolean) => {
    if (answered.current) return;
    answered.current = true;
    setOpen(false);
    if (accepted) {
      trackFeature("hours", "import_popup_accepted");
      onImport();
    } else {
      trackFeature("hours", "import_popup_dismissed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && leave(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Bring in the hours you've already done</DialogTitle>
          <DialogDescription>
            {savedCount > 0 ? `You've saved ${savedCount} ${savedCount === 1 ? "place" : "places"}. ` : ""}
            Already tracking hours in a spreadsheet or notes? Paste or upload them and they're here in about a minute.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={() => leave(false)}>
            Not now
          </Button>
          <Button type="button" onClick={() => leave(true)}>
            Import hours
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ImportPrompt;
