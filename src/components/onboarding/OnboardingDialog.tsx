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
import { APPLICATION_YEAR_HINT, applicationChoiceToProfile, applicationYearOptions, profileCityState, stateToCode } from "@/components/profile/profileLogic";
import { useStudentProfile, type StudentProfile } from "@/components/profile/useStudentProfile";
import { UnderEighteenTip } from "@/components/path/UnderEighteenTip";
import { asksApplicationYear, normalizePath } from "@/lib/path";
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

/** Moves focus to the page's h1 (tabindex -1 so it can take focus). */
function focusPageHeading() {
  const h = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("h1");
  if (!h) return;
  if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
  h.focus();
}

/** Every field the dialog edits, from the profile as it is right now. */
function seedFromProfile(p: StudentProfile) {
  const cs = profileCityState(p);
  return {
    track: normalizePath(p.pre_med_track) as TrackChoice | null,
    journey:
      p.application_cycle != null ? String(p.application_cycle) : p.journey_stage === "exploring" || p.journey_stage === "accepted" ? p.journey_stage : null,
    city: cs.city,
    state: cs.state ?? p.state ?? "",
    school: p.university ?? "",
    gradYear: p.graduation_year,
  };
}

interface OnboardingDialogProps {
  open: boolean;
  profile: StudentProfile;
  /**
   * Called once when the student finishes ("done") or leaves early by any route ("skipped"). `allVisited` is true
   * when every step was shown, so a student who opened the dialog and closed it at once is not marked "set up".
   */
  onComplete: (status: OnboardingFlag, step: number, allVisited: boolean) => void;
}

/** Three optional steps. Escape, the X and "Skip this step" never block the app. */
export function OnboardingDialog({ open, profile, onComplete }: OnboardingDialogProps) {
  const { update } = useStudentProfile();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const completed = useRef(false);

  const seeded = seedFromProfile(profile);
  const [track, setTrack] = useState<TrackChoice | null>(seeded.track);
  const [journey, setJourney] = useState<string | null>(seeded.journey);
  const [city, setCity] = useState(seeded.city);
  const [stateText, setStateText] = useState(seeded.state);
  const [school, setSchool] = useState(seeded.school);
  const [gradYear, setGradYear] = useState<number | null>(seeded.gradYear);
  const visited = useRef<Set<number>>(new Set([0]));
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [savedCity, setSavedCity] = useState<string | null>(null);
  const askHeard = !profile.heard_about;
  const [heard, setHeard] = useState("");

  const yearOptions = useMemo(() => applicationYearOptions(), []);
  const years = getGraduationYears(new Date(), profile.graduation_year).map((y) => ({ key: y, label: String(y) }));

  // A reopened dialog (Help menu) starts fresh from what the profile holds now, and can finish again.
  useEffect(() => {
    if (!open) return;
    completed.current = false;
    visited.current = new Set([0]);
    const s0 = seedFromProfile(profileRef.current);
    setStep(0);
    setBusy(false);
    setTrack(s0.track);
    setJourney(s0.journey);
    setCity(s0.city);
    setStateText(s0.state);
    setSchool(s0.school);
    setGradYear(s0.gradYear);
    setSavedCity(null);
    setHeard("");
  }, [open]);

  // Move focus to the new step's title so a screen reader announces it (the first step is focused by the dialog).
  useEffect(() => {
    if (open && step > 0) titleRef.current?.focus();
  }, [open, step]);

  /** What the current step holds, as a profile patch. Empty when there is nothing to save. */
  const stepPatch = (): Parameters<typeof update>[0] => {
    const patch: Parameters<typeof update>[0] = {};
    if (step === 0) {
      if (track) patch.pre_med_track = trackToColumn(track);
      if (journey && asksApplicationYear(track)) Object.assign(patch, applicationChoiceToProfile(journey));
    } else if (step === 1) {
      const c = sanitizeTextInput(city).slice(0, 100);
      const code = stateToCode(sanitizeTextInput(stateText));
      if (c && code) {
        patch.city = c;
        patch.state = code;
      }
    } else {
      const u = sanitizeTextInput(school).slice(0, 200);
      if (u) patch.university = u;
      if (gradYear) patch.graduation_year = gradYear;
      const h = askHeard ? sanitizeTextInput(heard).trim().slice(0, 500) : "";
      if (h) {
        patch.heard_about = h;
        patch.heard_about_at = new Date().toISOString();
      }
    }
    return patch;
  };

  const finish = (status: OnboardingFlag) => {
    if (completed.current) return;
    completed.current = true;
    onComplete(status, step + 1, visited.current.size >= TOTAL_STEPS);
  };

  /** Leaving by Escape, the X or the last "Skip": keep what this step already holds, then close. */
  const closeKeepingAnswers = async () => {
    if (completed.current || busy) return;
    const patch = stepPatch();
    if (Object.keys(patch).length) await update(patch);
    finish("skipped");
  };

  const advance = () => {
    visited.current.add(step + 1);
    setStep((s) => s + 1);
  };

  const saved = (n: number) => trackFeature("onboarding", "step_saved", { step: n });

  const next = async () => {
    if (busy) return;
    const patch = stepPatch();
    if (Object.keys(patch).length) {
      setBusy(true);
      const ok = await update(patch);
      setBusy(false);
      if (!ok) return;
      saved(step + 1);
      if (step === 1 && patch.city) setSavedCity(String(patch.city));
    }
    if (step >= TOTAL_STEPS - 1) finish("done");
    else advance();
  };

  /** "Skip this step" still keeps anything already filled in on it. */
  const skipStep = async () => {
    if (busy) return;
    if (step >= TOTAL_STEPS - 1) {
      await closeKeepingAnswers();
      return;
    }
    const patch = stepPatch();
    if (Object.keys(patch).length) await update(patch);
    advance();
  };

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
    <Dialog open={open} onOpenChange={(o) => { if (!o) void closeKeepingAnswers(); }}>
      <DialogContent
        className="max-w-lg"
        onCloseAutoFocus={(e) => {
          // Return focus to the page heading instead of dropping it on <body>.
          e.preventDefault();
          focusPageHeading();
        }}
      >
        <div className="space-y-2">
          <p className="text-meta text-muted-foreground" aria-live="polite">Step {step + 1} of {TOTAL_STEPS}</p>
          <Progress value={((step + 1) / TOTAL_STEPS) * 100} aria-label={`Step ${step + 1} of ${TOTAL_STEPS}`} />
        </div>
        <div className="space-y-1">
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">{titles.t}</DialogTitle>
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
                <Label htmlFor="ob-city" className="text-meta font-medium text-foreground">City</Label>
                <CityAutocomplete
                  id="ob-city"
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
          <Button type="button" variant="ghost" onClick={() => void skipStep()} disabled={busy}>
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
