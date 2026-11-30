import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface ProfileGateProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missingFields: string[];
  action?: string; // e.g., "leave a review", "ask a question"
}

export function ProfileGate({
  open,
  onOpenChange,
  missingFields,
  action = "participate",
}: ProfileGateProps) {
  const navigate = useNavigate();

  const handleCompleteProfile = () => {
    onOpenChange(false);
    navigate("/settings");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Finish your profile first</DialogTitle>
          <DialogDescription className="text-left">
            To {action}, add a few details to your profile. Other students see your name next to what you share.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <p className="mb-1 text-ui font-semibold text-foreground">Still missing</p>
          <ul className="list-disc space-y-0.5 pl-5 text-ui text-foreground">
            {missingFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCompleteProfile}>
            Go to your profile
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
