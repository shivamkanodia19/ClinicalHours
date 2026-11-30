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
import { Callout } from "@/components/layout/Callout";

interface VerificationGateProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action?: string; // e.g., "add opportunities", "use premium features", "purchase premium"
}

export function VerificationGate({
  open,
  onOpenChange,
  action = "use this feature",
}: VerificationGateProps) {
  const navigate = useNavigate();

  const handleVerify = () => {
    onOpenChange(false);
    navigate("/check-email");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Verify your email first</DialogTitle>
          <DialogDescription className="text-left">
            To {action}, click the link we emailed you when you signed up.
          </DialogDescription>
        </DialogHeader>

        <Callout variant="warning" className="my-2 text-ui">
          If the email isn't verified within 24 hours of signing up, we delete the account.
        </Callout>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleVerify}>
            Verify my email
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
