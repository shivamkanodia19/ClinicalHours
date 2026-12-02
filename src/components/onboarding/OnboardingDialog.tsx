import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { DatalistInput } from "@/components/DatalistInput";
import { COMMON_UNIVERSITIES } from "@/lib/data/universities";
import { US_STATES } from "@/lib/data/usStates";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { sanitizeTextInput } from "@/lib/inputValidation";
import { trackFeature } from "@/lib/tracking";
import { APPLICATION_YEAR_HINT, applicationChoiceToProfile, applicationYearOptions, stateToCode } from "@/components/profile/profileLogic";
import { useStudentProfile, type StudentProfile } from "@/components/profile/useStudentProfile";
import { UnderEighteenTip } from "@/components/path/UnderEighteenTip";
import { asksApplicationYear } from "@/lib/path";
import { TRACK_CHOICES, splitCityState, trackToColumn, type OnboardingFlag, type TrackChoice } from "./onboardingLogic";

const TOTAL_STEPS = 3;

function Chips<T extends string | number>({
  label, items, selected, onPick,
}: {
  label: string;
  items: { key: T; label: string }[];
  selected: T | null;
  onPick: (key: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="space-y-1.5">
      <p id={labelId} className="text-meta font-medium text-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={labelId}>
        {items.map((it) => (
          <Button
            key={String(it.key)}
            type="button"
            size="sm"
            variant={selected === it.key ? "default" : "outline"}
            aria-pressed={selected === it.key}
            className="h-9 px-3 text-ui tabular-nums"
            onClick={() => onPick(it.key)}
          >
            {it.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

interface OnboardingDialogProps {
  open: boolean;
  profile: StudentProfile;
  /** Called once when the student finishes ("done") or leaves early by any route ("skipped"). */
  onComplete: (status: OnboardingFlag, step: number) => void;
}

/** Three optional steps. Escape, the X and "Skip this step" never block the app. */
export function OnboardingDialog({ open, profile, onComplete }: OnboardingDialogProps) {
  const { update } = useStudentProfile();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const completed = useRef(false);

  const [track, setTrack] = useState<TrackChoice | null>(null);
  const [journey, setJourney] = useState<string | null>(null);
  const [city, setCity] = useState(profile.city ?? "");
  const [stateText, setStateText] = useState(profile.state ?? "");
  const [school, setSchool] = useState(profile.university ?? "");
  const [gradYear, setGradYear] = useState<number | null>(profile.graduation_year);
  const [savedCity, setSavedCity] = useState<string | null>(null);
  const askHeard = !profile.heard_about;
  const [heard, setHeard] = useState("");

  const yearOptions = useMemo(() => applicationYearOptions(), []);
  const years = getGraduationYears(new Date(), profile.graduation_year).map((y) => ({ key: y, label: String(y) }));

  // A reopened dialog (Help menu) starts fresh and can finish again.
  useEffect(() => {
    if (!open) return;
    completed.current = false;
    setStep(0);
    setBusy(false);
  }, [open]);

  const finish = (status: OnboardingFlag) => {
    if (completed.current) return;
    completed.current = true;
    onComplete(status, step + 1);
  };

  const advance = () => setStep((s) => s + 1);

  const saved = (n: number) => trackFeature("onboarding", "step_saved", { step: n });

  const next = async () => {
    if (busy) return;
    if (step === 0) {
      const patch: Parameters<typeof update>[0] = {};
      if (track) patch.pre_med_track = trackToColumn(track);
      if (journey && asksApplicationYear(track)) Object.assign(patch, applicationChoiceToProfile(journey));
      if (Object.keys(patch).length) {
        setBusy(true);
        const ok = await update(patch);
        setBusy(false);
        if (!ok) return;
        saved(1);
      }
      advance();
    } else if (step === 1) {
      const c = sanitizeTextInput(city).slice(0, 100);
      const s = sanitizeTextInput(stateText).slice(0, 40);
      if (c && s) {
        setBusy(true);
        const ok = await update({ city: c, state: s });
        setBusy(false);
        if (!ok) return;
        setSavedCity(c);
        saved(2);
      }
      advance();
    } else {
      const u = sanitizeTextInput(school).slice(0, 200);
      const patch: Parameters<typeof update>[0] = {};
      if (u) patch.university = u;
      if (gradYear) patch.graduation_year = gradYear;
      const h = askHeard ? sanitizeTextInput(heard).trim().slice(0, 500) : "";
      if (h) {
        patch.heard_about = h;
        patch.heard_about_at = new Date().toISOString();
      }
      if (Object.keys(patch).length) {
        setBusy(true);
        const ok = await update(patch);
        setBusy(false);
        if (!ok) return;
        saved(3);
      }
      finish("done");
    }
  };

  const skipStep = () => (step >= TOTAL_STEPS - 1 ? finish("skipped") : advance());

  const cityFilled = city.trim() !== "";
  const stateFilled = stateText.trim() !== "";
  const stateInvalid = stateFilled && !stateToCode(sanitizeTextInput(stateText));
  const halfFilled = cityFilled !== stateFilled;
  const nextDisabled = busy || (step === 1 && (halfFilled || stateInvalid));

  const titles = [
    { t: "What are you working toward?", d: "Pick one. This only tunes what we show you." },
    { t: "Where should we look for openings?", d: "We sort hospitals and clinics by distance from you." },
    { t: "Your school and graduation year", d: "This unlocks your class benchmark. It stays private." },
  ][step];

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) finish("skipped"); }}>
      <DialogContent className="max-w-lg">
        <div className="space-y-2">
          <p className="text-meta text-muted-foreground">Step {step + 1} of {TOTAL_STEPS}</p>
          <Progress value={((step + 1) / TOTAL_STEPS) * 100} aria-label={`Step ${step + 1} of ${TOTAL_STEPS}`} />
        </div>
        <div className="space-y-1">
          <DialogTitle>{titles.t}</DialogTitle>
          <DialogDescription>{titles.d}</DialogDescription>
        </div>

        <div className="space-y-5">
          {step === 0 && (
            <>
              <Chips<TrackChoice> label="Career path" items={TRACK_CHOICES} selected={track} onPick={setTrack} />
              {asksApplicationYear(track) ? (
                <>
                  <Chips<string> label="Application year: when are you applying?" items={yearOptions} selected={journey} onPick={setJourney} />
                  <p className="text-meta text-muted-foreground">{APPLICATION_YEAR_HINT}</p>
                </>
              ) : (
                <UnderEighteenTip />
              )}
              <p className="text-meta text-muted-foreground">You can change this any time in Settings.</p>
            </>
          )}

          {step === 1 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="text-meta font-medium text-foreground">City</p>
                <CityAutocomplete
                  value={city}
                  onValueChange={(v) => {
                    // The search returns "Austin, Texas": keep the city and fill State from it.
                    const sp = splitCityState(v);
                    setCity(sp.city);
                    if (sp.state) setStateText(sp.state);
                  }} placeholder="Search for a city…"
                  className="h-10"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ob-state" className="text-meta font-medium text-foreground">State</Label>
                <DatalistInput
                  id="ob-state"
                  value={stateText}
                  onValueChange={setStateText}
                  options={US_STATES}
                  placeholder="Type or pick a state"
                  className="h-10"
                />
                {stateInvalid && <p role="alert" className="text-meta text-destructive">Pick a US state, like TX.</p>}
              </div>
              {halfFilled && !stateInvalid && (
                <p className="text-meta text-muted-foreground sm:col-span-2">Add both, or skip.</p>
              )}
            </div>
          )}

          {step === 2 && (
            <>
              {savedCity && (
                <p role="status" className="text-meta text-success">
                  Done. You will see openings near {savedCity} on your dashboard.
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="ob-school" className="text-meta font-medium text-foreground">School</Label>
                <DatalistInput
                  id="ob-school"
                  value={school}
                  onValueChange={setSchool}
                  options={COMMON_UNIVERSITIES}
                  homeState={stateText}
                  placeholder="Start typing your school"
                  className="h-10"
                  showCustomHint
                  onNoMatch={() => trackFeature("school", "no_match", { source: "onboarding" })}
                />
              </div>
              <Chips<number> label="Graduation year" items={years} selected={gradYear} onPick={setGradYear} />
              {askHeard && (
                <div className="space-y-1">
                  <Label htmlFor="ob-heard" className="text-meta font-medium text-foreground">
                    How did you hear about ClinicalHours? <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="ob-heard"
                    value={heard}
                    onChange={(e) => setHeard(e.target.value)}
                    maxLength={500}
                    placeholder="A friend, my advisor, TikTok, a Google search..."
                    className="h-10"
                  />
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={skipStep} disabled={busy}>
            Skip this step
          </Button>
          <Button type="button" onClick={() => void next()} disabled={nextDisabled}>
            {step === TOTAL_STEPS - 1 ? "Finish" : "Next"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default OnboardingDialog;
