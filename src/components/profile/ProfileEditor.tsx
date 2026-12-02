import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckCircle2, Circle, CloudOff, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CityAutocomplete } from "@/components/CityAutocomplete";
import { isCustomValue } from "@/components/DatalistInput";
import { suggestOptions } from "@/lib/data/suggest";
import { COMMON_UNIVERSITIES } from "@/lib/data/universities";
import { PATH_CHOICES, asksApplicationYear, defaultGoalForPath, normalizePath, type Path } from "@/lib/path";
import { useHoursGoal } from "@/components/dashboard/goals";
import { toast } from "sonner";
import { UnderEighteenTip } from "@/components/path/UnderEighteenTip";
import { COMMON_MAJORS } from "@/lib/data/majors";
import { US_STATES } from "@/lib/data/usStates";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { sanitizeTextInput, validateGPA, validateLinkedInURL, validatePhoneNumber } from "@/lib/inputValidation";
import { trackFeature } from "@/lib/tracking";
import { HeardAboutField } from "@/components/feedback/HeardAboutField";
import { EMPTY_HEARD, decodeHeard, encodeHeard, type HeardValue } from "@/lib/heardAbout";
import { cn } from "@/lib/utils";
import { ResumeDropzone } from "./ResumeDropzone";
import {
  HOSPITAL_ONLY_PAYOFF, completenessPercent, normalizeLinkedIn, profileCityState, profileFields, splitCityText, profileUnlocks, stateToCode, applicationChoiceToProfile, applicationYearOptions, APPLICATION_YEAR_HINT,
} from "./profileLogic";
import { SignInPrompt } from "./SignInPrompt";
import { useStudentProfile, type ProfilePatch } from "./useStudentProfile";

type Status = "idle" | "saving" | "saved" | "error";
type Validated = { ok: boolean; value?: string; error?: string };

const DEBOUNCE_MS = 600;

interface AutoTextProps {
  id: string;
  label: string;
  value: string;
  onSave: (value: string) => void;
  validate?: (raw: string) => Validated;
  options?: string[];
  /** Show a neutral "we'll save it as typed" hint when the typed text matches no option. */
  customHint?: boolean;
  /** One muted line under the input saying what the field is used for. */
  usedFor?: string;
  type?: string;
  inputMode?: "text" | "tel" | "decimal" | "url";
  placeholder?: string;
  maxLength?: number;
  optional?: boolean;
  autoComplete?: string;
  /** The student's state; school suggestions in it rank first. */
  homeState?: string | null;
}

/** Text input that saves ~600ms after the last keystroke, and on blur or unmount. */
function AutoText({ id, label, value, onSave, validate, options, customHint, usedFor, type = "text", inputMode, placeholder, maxLength, optional, autoComplete, homeState }: AutoTextProps) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dirty = useRef(false);
  const latest = useRef(value);
  const saved = useRef(value);
  const cb = useRef({ onSave, validate });
  cb.current = { onSave, validate };
  saved.current = value;

  useEffect(() => {
    if (!dirty.current) {
      setText(value);
      latest.current = value;
    }
  }, [value]);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const raw = latest.current;
    const r: Validated = cb.current.validate ? cb.current.validate(raw) : { ok: true, value: sanitizeTextInput(raw) };
    if (!r.ok) {
      setError(r.error ?? "Check this value.");
      return;
    }
    setError(null);
    if ((r.value ?? "") !== saved.current) cb.current.onSave(r.value ?? "");
  }, []);

  useEffect(() => () => flush(), [flush]);

  const suggestions = useMemo(() => (options && focused ? suggestOptions(text, options, 6, homeState) : []), [options, focused, text, homeState]);
  const noMatch = !!options && !!customHint && focused && suggestions.length === 0 && isCustomValue(text, options);
  useEffect(() => {
    if (!noMatch) return;
    const t = setTimeout(() => trackFeature("school", "no_match", { source: "settings", field: id }), 1200);
    return () => clearTimeout(t);
  }, [noMatch, text]);
  const pick = (opt: string) => {
    setText(opt);
    latest.current = opt;
    dirty.current = true;
    flush();
  };

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-meta">
        {label}
        {optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
      </Label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-err` : undefined}
        className="h-9"
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          latest.current = v;
          dirty.current = true;
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, DEBOUNCE_MS);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          flush();
        }}
      />
      {suggestions.length > 0 && (
        <ul aria-label={`${label} suggestions`} className="flex flex-wrap gap-1.5 pt-0.5">
          {suggestions.map((s) => (
            <li key={s}>
              <button
                type="button"
                // mousedown fires before the input's blur, so the pick lands before the field closes
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s);
                }}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-foreground hover:bg-accent"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
      {options && customHint && suggestions.length === 0 && isCustomValue(text, options) && (
        <p className="text-meta text-muted-foreground">Not in our list? That&apos;s fine, we&apos;ll save it as typed.</p>
      )}
      {usedFor && <p className="text-meta text-muted-foreground">{usedFor}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-meta text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Chips<T extends string | number>({
  label, items, selected, onPick,
}: {
  label: string;
  items: { key: T; label: string }[];
  selected: T | null;
  onPick: (key: T) => void;
}) {
  return (
    <div className="space-y-1">
      <p id={`chips-${label.replace(/\s+/g, "-")}`} className="text-meta font-medium text-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`chips-${label.replace(/\s+/g, "-")}`}>
        {items.map((it) => (
          <Button
            key={String(it.key)}
            type="button"
            size="sm"
            variant={selected === it.key ? "default" : "outline"}
            aria-pressed={selected === it.key}
            className="h-7 px-2.5 text-meta tabular-nums"
            onClick={() => onPick(it.key)}
          >
            {it.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function SaveIndicator({ status }: { status: Status }) {
  return (
    <span className="flex min-w-[4.5rem] items-center justify-end gap-1 text-meta" aria-live="polite">
      {status === "saving" && (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Saving
        </span>
      )}
      {status === "saved" && (
        <span className="flex items-center gap-1 text-success">
          <Check className="h-3 w-3" aria-hidden /> Saved
        </span>
      )}
      {status === "error" && (
        <span className="flex items-center gap-1 text-destructive">
          <CloudOff className="h-3 w-3" aria-hidden /> Not saved
        </span>
      )}
    </span>
  );
}

const validators = {
  name: (raw: string): Validated => {
    const v = sanitizeTextInput(raw).slice(0, 100);
    return v ? { ok: true, value: v } : { ok: false, error: "Name can't be empty." };
  },
  phone: (raw: string): Validated => {
    const r = validatePhoneNumber(raw);
    return r.valid ? { ok: true, value: r.normalized ?? "" } : { ok: false, error: r.error ?? "Check the phone number." };
  },
  linkedin: (raw: string): Validated => {
    const v = normalizeLinkedIn(sanitizeTextInput(raw));
    const r = validateLinkedInURL(v);
    return r.valid ? { ok: true, value: v } : { ok: false, error: r.error ?? "Use a linkedin.com address." };
  },
  gpa: (raw: string): Validated => {
    const v = sanitizeTextInput(raw);
    const r = validateGPA(v);
    return r.valid ? { ok: true, value: v } : { ok: false, error: r.error ?? "GPA must be 0 to 4.0." };
  },
  state: (raw: string): Validated => {
    const v = sanitizeTextInput(raw);
    if (!v) return { ok: true, value: "" };
    return stateToCode(v) ? { ok: true, value: v } : { ok: false, error: "Pick a US state." };
  },
};

export function ProfileEditor() {
  const { profile, canEdit, isLoading, isError, userId, update, refetch } = useStudentProfile();
  const { goal: currentGoal, source: goalSource, setGoal } = useHoursGoal();
  const [heard, setHeard] = useState<HeardValue>(EMPTY_HEARD);
  const savedHeard = profile?.heard_about ?? null;
  useEffect(() => setHeard(decodeHeard(savedHeard)), [savedHeard]);
  const [status, setStatus] = useState<Status>("idle");
  const pending = useRef(0);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = useCallback(
    async (field: string, patch: ProfilePatch): Promise<boolean> => {
      pending.current += 1;
      clearTimeout(fadeTimer.current);
      setStatus("saving");
      const ok = await update(patch);
      pending.current -= 1;
      if (ok) trackFeature("profile", "field_saved", { field });
      if (pending.current === 0) {
        setStatus(ok ? "saved" : "error");
        if (ok) fadeTimer.current = setTimeout(() => setStatus("idle"), 2500);
      }
      return ok;
    },
    [update],
  );
  useEffect(() => () => clearTimeout(fadeTimer.current), []);

  // /settings?tab=profile#application-year lands on the Application year chips.
  const profileReady = !!profile;
  useEffect(() => {
    if (!profileReady || window.location.hash !== "#application-year") return;
    document.getElementById("application-year")?.scrollIntoView({ block: "center" });
  }, [profileReady]);

  const years = useMemo(() => getGraduationYears(new Date(), profile?.graduation_year).map((y) => ({ key: y, label: String(y) })), [profile?.graduation_year]);
  const cycleItems = useMemo(() => applicationYearOptions(), []);

  if (!canEdit) return <SignInPrompt>Sign in to build your profile.</SignInPrompt>;
  if (isError && !profile) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-ui text-muted-foreground">
        We couldn't load your profile.
        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  if (isLoading || !profile) {
    return (
      <p className="flex items-center gap-2 text-ui text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading your profile…
      </p>
    );
  }

  const path = normalizePath(profile.pre_med_track);
  const askYear = asksApplicationYear(path);
  const pct = completenessPercent(profile);
  const fields = profileFields(profile);
  const doneCount = fields.filter((f) => f.done).length;
  const unlocks = profileUnlocks(profile);
  const cycleSelected =
    profile.application_cycle != null ? String(profile.application_cycle) : profile.journey_stage === "exploring" || profile.journey_stage === "accepted" ? profile.journey_stage : null;

  // Older rows hold "Bryan, Texas" in city: show the clean city and let the state column catch up on the next save.
  const cityNow = profileCityState(profile);
  const saveCity = (raw: string) => {
    const text = sanitizeTextInput(raw).slice(0, 100).trim();
    if (!text) {
      void commit("city", { city: null });
      return;
    }
    const sp = splitCityText(text);
    void commit("city", sp.state ? { city: sp.city, state: sp.state } : { city: sp.city });
  };

  const pickPath = async (k: string) => {
    if (k === "none") {
      await commit("pre_med_track", { pre_med_track: null });
      return;
    }
    const next = k as Path;
    const ok = await commit("pre_med_track", { pre_med_track: next });
    if (!ok) return;
    const def = defaultGoalForPath(next);
    const label = PATH_CHOICES.find((c) => c.key === next)?.label ?? next;
    const yours = goalSource !== "default" ? currentGoal : def;
    const before = path;
    toast.success(`Path set to ${label}. Your goal is ${yours.toLocaleString("en-US")} hrs.`, {
      duration: 10_000,
      // Undo puts the old path back (the goal follows the path unless the student set their own).
      action: {
        label: "Undo",
        onClick: () => {
          void commit("pre_med_track", { pre_med_track: before }).then((back) => (back ? toast.success("Path put back.") : toast.error("Couldn't undo that. Pick your path again.")));
        },
      },
      cancel: yours !== def ? { label: `Use the ${def}-hour default`, onClick: () => void setGoal(null) } : undefined,
    });
  };

  const pickCycle = (key: string) => {
    void commit("application_cycle", applicationChoiceToProfile(key));
  };

  return (
    <div className="space-y-4">
      <aside aria-label="What this unlocks" className="rounded-md border border-border bg-surface-sunken p-3">
        <h3 className="font-sans text-ui font-semibold text-foreground">What this unlocks</h3>
        <ul className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {unlocks.map((u) => (
            <li key={u.feature} className="flex items-start gap-2">
              {u.done ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Unlocked" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not yet" />
              )}
              <div className="min-w-0">
                <p className={cn("text-ui font-medium", u.done ? "text-foreground" : "text-muted-foreground")}>
                  {u.feature === "Application kit" && u.done ? <Link to="/kit" className="link">{u.feature}</Link> : u.feature}
                </p>
                <p className="text-meta text-muted-foreground">{u.needs}</p>
              </div>
            </li>
          ))}
        </ul>
      </aside>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-ui font-medium text-foreground">
              Profile details {pct}% filled in <span className="font-normal text-muted-foreground tabular-nums">({doneCount} of {fields.length})</span>
            </p>
            <SaveIndicator status={status} />
          </div>
          <Progress value={pct} aria-label={`Profile details ${pct}% filled in`} />
          <p className="text-meta text-muted-foreground">
            {doneCount === fields.length ? "Everything is filled in. " : `Still missing: ${fields.filter((f) => !f.done).map((f) => f.label).join(", ")}. `}
            Everything saves as you type. Nothing here is required.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <AutoText id="pf-name" label="Full name" value={profile.full_name === "Anonymous User" ? "" : profile.full_name ?? ""} validate={validators.name} onSave={(v) => void commit("full_name", { full_name: v })} maxLength={100} autoComplete="name" />
          <AutoText id="pf-phone" label="Phone" optional usedFor={HOSPITAL_ONLY_PAYOFF} type="tel" inputMode="tel" value={profile.phone ?? ""} validate={validators.phone} onSave={(v) => void commit("phone", { phone: v })} maxLength={20} autoComplete="tel" />
          <AutoText id="pf-school" label="School" value={profile.university ?? ""} options={COMMON_UNIVERSITIES} homeState={profile.state} customHint placeholder="Start typing your school" onSave={(v) => void commit("university", { university: v })} maxLength={150} />
          {askYear && (
            <AutoText id="pf-major" label="Major" value={profile.major ?? ""} options={COMMON_MAJORS} customHint placeholder="Start typing your major" onSave={(v) => void commit("major", { major: v })} maxLength={100} />
          )}
        </div>

        <Chips label="Career path" items={[...PATH_CHOICES, { key: "none", label: "Not sure" }]} selected={path} onPick={(k) => void pickPath(k)} />
        {!askYear && <UnderEighteenTip className="-mt-2" />}

        <div className="space-y-1">
          <Chips label="Graduation year" items={years} selected={profile.graduation_year} onPick={(y) => void commit("graduation_year", { graduation_year: y })} />
          {profile.graduation_year != null && (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-meta text-muted-foreground" onClick={() => void commit("graduation_year", { graduation_year: null })}>
              Clear<span className="sr-only"> graduation year</span>
            </Button>
          )}
        </div>
        {askYear && (
          <div id="application-year" className="scroll-mt-28 space-y-1">
            <Chips label="Application year" items={cycleItems} selected={cycleSelected} onPick={pickCycle} />
            <p className="text-meta text-muted-foreground">{APPLICATION_YEAR_HINT}</p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="pf-city" className="text-meta">City</Label>
            <CityAutocomplete
              id="pf-city"
              value={cityNow.city}
              onValueChange={saveCity}
              placeholder="Search for a city…"
              className="h-9"
            />
            {cityNow.city && !cityNow.state && (
              <p className="text-meta text-muted-foreground">Add your state next so we can find openings near {cityNow.city}.</p>
            )}
          </div>
          <AutoText id="pf-state" label="State" value={profile.state || cityNow.state || ""} options={US_STATES} validate={validators.state} placeholder="Type or pick a state" onSave={(v) => void commit("state", { state: v })} maxLength={40} autoComplete="address-level1" />
          <AutoText id="pf-linkedin" label="LinkedIn" optional usedFor={HOSPITAL_ONLY_PAYOFF} type="url" inputMode="url" value={profile.linkedin_url ?? ""} validate={validators.linkedin} placeholder="linkedin.com/in/you" onSave={(v) => void commit("linkedin_url", { linkedin_url: v })} maxLength={200} />
          <AutoText id="pf-gpa" label="GPA" optional usedFor={HOSPITAL_ONLY_PAYOFF} inputMode="decimal" value={profile.gpa != null ? String(profile.gpa) : ""} validate={validators.gpa} onSave={(v) => void commit("gpa", { gpa: v ? parseFloat(v) : null })} maxLength={4} />
        </div>

        <div className="space-y-1">
          <p className="text-meta font-medium text-foreground">
            Resume <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          {userId && (
            <ResumeDropzone userId={userId} path={profile.resume_url || null} onChange={async (p) => commit("resume_url", { resume_url: p })} />
          )}
          <p className="text-meta text-muted-foreground">{HOSPITAL_ONLY_PAYOFF}</p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="pf-heard" className="text-meta">How did you hear about us? <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <HeardAboutField
            id="pf-heard"
            value={heard}
            onChange={(v) => {
              setHeard(v);
              const e = encodeHeard(v);
              if (e && e !== savedHeard) void commit("heard_about", { heard_about: e, heard_about_at: new Date().toISOString() });
            }}
            onDetailBlur={(v) => {
              const e = encodeHeard(v);
              if (e && e !== savedHeard) void commit("heard_about", { heard_about: e, heard_about_at: new Date().toISOString() });
            }}
          />
        </div>
      </div>

    </div>
  );
}

export default ProfileEditor;
