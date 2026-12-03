import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DatalistInput } from "@/components/DatalistInput";
import { COMMON_UNIVERSITIES } from "@/lib/data/universities";
import { COMMON_MAJORS } from "@/lib/data/majors";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { sanitizeTextInput } from "@/lib/inputValidation";
import { gateMissing } from "@/components/profile/profileLogic";
import { useStudentProfile, type ProfilePatch } from "@/components/profile/useStudentProfile";

interface ProfileGateProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Labels of what was missing when the gate opened. The form itself reads the live profile. */
  missingFields: string[];
  action?: string; // e.g., "leave a review", "ask a question"
  /** Called after the details are saved, so the student can carry on with what they were doing. */
  onContinue?: () => void;
}

/** Asks for the missing school, major (not for high school) and graduation year right here, then lets the student continue. */
export function ProfileGate({ open, onOpenChange, action = "participate", onContinue }: ProfileGateProps) {
  const { profile, update } = useStudentProfile();
  const missing = profile ? gateMissing(profile) : [];
  const need = (key: string) => missing.some((f) => f.key === key);

  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [major, setMajor] = useState("");
  const [year, setYear] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setSchool("");
      setMajor("");
      setYear("");
    }
  }, [open]);

  const years = getGraduationYears(new Date(), profile?.graduation_year);
  const showMajor = need("major");
  const copyFields = ["school", showMajor ? "major" : null, "graduation year"].filter(Boolean);
  const listed = copyFields.length > 2 ? `${copyFields.slice(0, -1).join(", ")} and ${copyFields[copyFields.length - 1]}` : copyFields.join(" and ");

  const save = async () => {
    const patch: ProfilePatch = {};
    if (need("full_name") && sanitizeTextInput(name)) patch.full_name = sanitizeTextInput(name).slice(0, 100);
    if (need("university") && sanitizeTextInput(school)) patch.university = sanitizeTextInput(school).slice(0, 200);
    if (showMajor && sanitizeTextInput(major)) patch.major = sanitizeTextInput(major).slice(0, 100);
    if (need("graduation_year") && year) patch.graduation_year = Number(year);
    if (Object.keys(patch).length === 0) {
      toast.error("Fill in the fields above to continue.");
      return;
    }
    setSaving(true);
    const ok = await update(patch);
    setSaving(false);
    if (!ok) return;
    // Anything still empty is the student's call; the action they started checks again when they submit.
    onOpenChange(false);
    onContinue?.();
    if (!onContinue) toast.success("Saved. You can post now.");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Finish your profile first</DialogTitle>
          <DialogDescription className="text-left">
            Add your {listed} to {action === "participate" ? "post" : action}. Other students see your name next to what you share.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {need("full_name") && (
            <div className="space-y-1">
              <Label htmlFor="gate-name">Full name</Label>
              <Input id="gate-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" />
            </div>
          )}
          {need("university") && (
            <div className="space-y-1">
              <Label htmlFor="gate-school">School</Label>
              <DatalistInput id="gate-school" value={school} onValueChange={setSchool} options={COMMON_UNIVERSITIES} placeholder="Start typing your school" showCustomHint />
            </div>
          )}
          {showMajor && (
            <div className="space-y-1">
              <Label htmlFor="gate-major">Major</Label>
              <DatalistInput id="gate-major" value={major} onValueChange={setMajor} options={COMMON_MAJORS} placeholder="Start typing your major" showCustomHint />
            </div>
          )}
          {need("graduation_year") && (
            <div className="space-y-1">
              <Label htmlFor="gate-year">Graduation year</Label>
              <select
                id="gate-year"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="h-10 w-full rounded-md border border-border-strong bg-surface px-2 text-ui text-foreground"
              >
                <option value="">Pick a year</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            Save and continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
