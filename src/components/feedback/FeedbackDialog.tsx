import { useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trackFeature } from "@/lib/tracking";
import { FeedbackForm } from "./FeedbackForm";

/** "Send feedback" from the Help menu and Settings: the same small form, from any page. */
export function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  useEffect(() => {
    if (open) trackFeature("feedback", "opened", { surface: "dialog" });
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>What would you like to see?</DialogTitle>
          <DialogDescription>Only the ClinicalHours team reads this. Never shown to anyone else.</DialogDescription>
        </DialogHeader>
        <FeedbackForm kind="wish" label="Your feedback" rows={4} autoFocus />
      </DialogContent>
    </Dialog>
  );
}
