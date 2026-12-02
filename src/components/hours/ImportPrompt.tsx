import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { useAuth } from "@/hooks/useAuth";
import { fromDayTwo } from "@/components/dashboard/promptOrder";
import { readKey, writeKey } from "@/lib/deviceKeys";
import { trackFeature } from "@/lib/tracking";

export const IMPORT_POPUP_ID = "import-popup";
const seenKey = (userId: string) => `ch_import_popup_seen:${userId}`;
/** Also honors the old "dismissed tip" mark, so accounts that already saw it do not see it again. */
const importPopupSeen = (userId: string): boolean => readKey(seenKey(userId)) === "1" || readKey(`ch_dismissed:${userId}:${IMPORT_POPUP_ID}`) === "1";
const markImportPopupSeen = (userId: string): void => writeKey(seenKey(userId), "1");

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
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const answered = useRef(false);

  useEffect(() => {
    // Never on the first day, and at most once per account ever: the mark is written the moment the popup opens (not when it is
    // dismissed, so a reload with it open cannot bring it back), in a key that "Show dismissed tips again" does not clear.
    if (!eligible || !userId || open || !fromDayTwo(user?.created_at) || importPopupSeen(userId)) return;
    const t = window.setTimeout(() => {
      markImportPopupSeen(userId);
      answered.current = false;
      setOpen(true);
      trackFeature("hours", "import_popup_shown", { saved: savedCount });
    }, 900);
    return () => window.clearTimeout(t);
  }, [eligible, userId, open, savedCount, user?.created_at]);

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
