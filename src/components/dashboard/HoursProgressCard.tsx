import { trackFeature } from "@/lib/tracking";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BentoCard } from "./BentoCard";
import { EDIT_GOAL_EVENT, formatDeadline, formatHours, goalProgressText, goalReachedText, hoursLabel, paceStatus, parseGoalInput, perWeekLabel, recentWeeklyPace, useApplyYear, useHoursGoal } from "./goals";
import { useStudentProfile } from "@/components/profile/useStudentProfile";
import { PATH_CHOICES, applicationSystem, asksApplicationYear, defaultGoalForPath, normalizePath } from "@/lib/path";
import { applicationChoiceToProfile, applicationYearOptions, journeyAnswered } from "@/components/profile/profileLogic";
import type { HourEntry } from "./types";
import { cn } from "@/lib/utils";

interface HoursProgressCardProps {
  totalHours: number;
  entries: HourEntry[];
  className?: string;
  /** Opens the hours import dialog. Shown as a normal-size button next to "Log hours". */
  onImport?: () => void;
  /** First day with no hours: no application-year question and no second Import / Log buttons (the start card above has them). */
  quiet?: boolean;
}

const R = 52;
const C = 2 * Math.PI * R;

/** The one real card on the Dashboard: total, ring, plain stat lines and the "Log hours" action. */
export function HoursProgressCard({ totalHours, entries, className, onImport, quiet = false }: HoursProgressCardProps) {
  const { goal, setGoal, source: goalSource } = useHoursGoal();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  const inputRef = useRef<HTMLInputElement>(null);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const committing = useRef(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { applyYear: storedYear } = useApplyYear();
  const { profile, update, canEdit } = useStudentProfile();
  const path = normalizePath(profile?.pre_med_track);
  const sys = applicationSystem(path);
  const pathLabel = path ? PATH_CHOICES.find((c) => c.key === path)?.label ?? null : null;
  const pathDefault = defaultGoalForPath(path);
  const goalIsCustom = goalSource !== "default" && goal !== pathDefault;
  const showYear = asksApplicationYear(path);
  // The shared profile is fresh after onboarding or Settings; the stored year is the guest fallback.
  const applyYear = profile?.application_cycle ?? storedYear;
  // "Not sure yet" and "Already accepted" count as having answered, so no "Set your year" nag.
  const yearAnswered = applyYear != null || (profile ? journeyAnswered(profile) : false);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);
  // The setup card's "Goal set to N hours. Change" link (same page: an event; from a listing page: /dashboard#goal).
  const goalRef = useRef(goal);
  goalRef.current = goal;
  useEffect(() => {
    const open = () => {
      setDraft(String(goalRef.current));
      setGoalError(null);
      setEditing(true);
    };
    if (window.location.hash === "#goal") open();
    window.addEventListener(EDIT_GOAL_EVENT, open);
    return () => window.removeEventListener(EDIT_GOAL_EVENT, open);
  }, []);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const pct = goal > 0 ? Math.min(totalHours / goal, 1) : 0;
  const remaining = Math.max(goal - totalHours, 0);
  const pace = useMemo(() => recentWeeklyPace(entries), [entries]);

  const status = useMemo(() => paceStatus({ totalHours, goal, recentPace: pace, applyYear }), [totalHours, goal, pace, applyYear]);
  const needed = status.kind === "behind" || status.kind === "on_pace" || status.kind === "no_recent" ? status.needed : null;

  const draftParse = parseGoalInput(draft, totalHours);
  const passedHint = editing && draftParse.ok && draftParse.alreadyPassed;

  const cancel = () => {
    setDraft(String(goal));
    setGoalError(null);
    setEditing(false);
  };

  const useDefault = async () => {
    if (committing.current) return;
    committing.current = true;
    setGoalError(null);
    setEditing(false);
    clearTimeout(savedTimer.current);
    setSaveState("saving");
    const ok = await setGoal(null);
    committing.current = false;
    if (ok) trackFeature("goal", "default_restored", { path: path ?? "none" });
    setSaveState(ok ? "saved" : "idle");
    if (ok) savedTimer.current = setTimeout(() => setSaveState("idle"), 2500);
  };

  const commit = async () => {
    if (committing.current) return;
    const r = parseGoalInput(draft, totalHours);
    if (r.ok === false) {
      // Stay in the editor and say why, instead of quietly reverting.
      setGoalError(r.error);
      inputRef.current?.focus();
      return;
    }
    // Leaving the field without changing the number must not turn the path default into a goal the student "set".
    if (r.value === goal) {
      setGoalError(null);
      setEditing(false);
      return;
    }
    committing.current = true;
    setGoalError(null);
    setEditing(false);
    clearTimeout(savedTimer.current);
    setSaveState("saving");
    const ok = await setGoal(r.value);
    committing.current = false;
    if (ok) trackFeature("goal", "changed", { goal: r.value });
    if (!ok) {
      // The profile write failed and was rolled back (the toast says so). Put the value back in the editor.
      setSaveState("idle");
      setDraft(String(r.value));
      setGoalError("Couldn't save the goal. Try again.");
      setEditing(true);
      return;
    }
    setSaveState("saved");
    savedTimer.current = setTimeout(() => setSaveState("idle"), 2500);
  };

  return (
    <BentoCard variant="card" title="Your clinical hours" className={className}>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
        <div className="relative h-[136px] w-[136px] shrink-0">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="60" cy="60" r={R} fill="none" stroke="hsl(var(--sand-soft))" strokeWidth="10" />
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="hsl(var(--brand-coral))"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
              className="transition-[stroke-dashoffset] duration-ring ease-ledger motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-4xl font-medium leading-none tracking-[-0.025em] text-foreground tabular-nums">
              {formatHours(totalHours)}
            </span>
            <span className="mt-1 text-meta text-muted-foreground tabular-nums">of {formatHours(goal)} hrs</span>
          </div>
          <span className="sr-only">
            {goalProgressText(totalHours, goal)}
          </span>
        </div>

        <dl className="w-full flex-1 divide-y divide-border border-y border-border text-ui">
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Goal</dt>
            <dd>
              {editing ? (
                <span className="flex items-center gap-1">
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="numeric"
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      setGoalError(null);
                    }}
                    onBlur={() => {
                      // Leaving the field saves a valid goal; an invalid one keeps the editor open with its message.
                      if (parseGoalInput(draft, totalHours).ok) void commit();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void commit();
                      if (e.key === "Escape") cancel();
                    }}
                    aria-label="Hours goal"
                    aria-invalid={!!goalError}
                    aria-describedby={goalError || passedHint ? "goal-msg" : undefined}
                    className="h-8 w-20 rounded-md border border-border-strong bg-surface px-2 text-right text-ui tabular-nums text-foreground"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void commit()}
                    aria-label="Save goal"
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(String(goal));
                    setGoalError(null);
                    setEditing(true);
                  }}
                  className="group inline-flex items-center gap-1.5 rounded-sm font-semibold tabular-nums text-foreground"
                >
                  {hoursLabel(goal)}
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
                  <span className="sr-only">Edit goal</span>
                </button>
              )}
              {!editing && saveState !== "idle" && (
                <span className="ml-2 text-meta font-normal text-muted-foreground" role="status">
                  {saveState === "saving" ? "Saving…" : "Saved"}
                </span>
              )}
            </dd>
          </div>
          {editing && goalSource !== "default" && (
            <div className="py-2 text-right text-meta">
              <button
                type="button"
                className="link"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void useDefault()}
              >
                Use the {pathLabel ?? "standard"} default ({formatHours(pathDefault)})
              </button>
            </div>
          )}
          {editing && (goalError || passedHint) && (
            <div id="goal-msg" className="py-2 text-right text-meta" role={goalError ? "alert" : "status"}>
              {goalError ? (
                <span className="text-destructive">{goalError}</span>
              ) : (
                <span className="text-muted-foreground">{goalReachedText(totalHours, draftParse.ok ? draftParse.value : goal)}</span>
              )}
            </div>
          )}
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Left to go</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {remaining > 0 ? hoursLabel(remaining) : "Goal reached"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Your pace, last 4 weeks</dt>
            <dd className="font-semibold tabular-nums text-foreground">{perWeekLabel(pace)}</dd>
          </div>
          {showYear && !(quiet && !yearAnswered) && (
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">{applyYear ? `Needed by ${formatDeadline(applyYear)}` : "Application year"}</dt>
            <dd>
              {needed !== null ? (
                <span className={cn("font-semibold tabular-nums", status.kind === "behind" ? "text-warning" : status.kind === "on_pace" ? "text-success" : "text-foreground")}>
                  {perWeekLabel(needed)}
                  {status.kind === "behind" && <span className="sr-only"> (your recent pace is below this)</span>}
                  {status.kind === "on_pace" && <span className="sr-only"> (your recent pace meets this)</span>}
                </span>
              ) : status.kind === "goal_reached" ? (
                <span className="font-semibold text-success">Goal reached</span>
              ) : status.kind === "deadline_passed" ? (
                <span className="font-semibold text-muted-foreground">Date has passed</span>
              ) : yearAnswered ? (
                <span className="font-semibold text-muted-foreground">
                  No deadline set
                  <Link to="/settings?tab=profile#application-year" className="link ml-2 text-meta font-medium">
                    Change<span className="sr-only"> application year</span>
                  </Link>
                </span>
              ) : canEdit && profile ? (
                // The one place that asks. Guests see the plain "Not set" text.
                <label className="inline-flex items-center gap-2 text-meta font-normal text-muted-foreground">
                  <span className="sr-only">Application year</span>
                  <select
                    aria-label="Application year"
                    defaultValue=""
                    onChange={(e) => {
                      const choice = e.target.value;
                      if (!choice) return;
                      const patch = applicationChoiceToProfile(choice);
                      void update(patch).then((ok) => {
                        if (ok) trackFeature("onboarding", "journey_answered", { stage: patch.journey_stage, choice });
                      });
                    }}
                    className="h-8 rounded-md border border-border-strong bg-surface px-2 text-ui text-foreground"
                  >
                    <option value="">Pick a year</option>
                    {applicationYearOptions().map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="font-semibold text-muted-foreground">Not set</span>
              )}
            </dd>
          </div>
          )}
        </dl>
      </div>

      {!editing && goalIsCustom && pathLabel && (
        <p className="mt-3 text-meta text-muted-foreground">
          Your goal is {formatHours(goal)}. The default for {pathLabel} is {formatHours(pathDefault)}.{" "}
          <button type="button" className="link" onClick={() => void useDefault()}>
            Use default
          </button>
        </p>
      )}

      {showYear && applyYear && (
        <p className="mt-3 text-meta text-muted-foreground">
          Based on the application year in your profile ({applyYear}), so the date used is {formatDeadline(applyYear)}.{" "}
          <Link to="/settings?tab=profile#application-year" className="link">
            Change it
          </Link>
        </p>
      )}

      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-[48ch] text-meta text-muted-foreground">
          {totalHours === 0
            ? "Log a shift when you finish it. Date, place and hours are all you need to start."
            : status.kind === "behind" && applyYear
              ? `At ${perWeekLabel(pace)} you'd reach about ${formatHours(status.projected)} hrs by ${formatDeadline(applyYear)}. Reaching ${goal} takes ${perWeekLabel(status.needed)}.`
              : status.kind === "no_recent"
                ? "No hours in the last 4 weeks, so there is no pace to compare yet. Log a shift to see where you stand."
                : `Each entry keeps the date, place and what you did, which is what ${sys.name} asks for later.`}
        </p>
        {!(quiet && totalHours === 0) && (
        <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto">
          {onImport && (
            <Button type="button" variant="outline" onClick={onImport}>
              Import
            </Button>
          )}
          <Button asChild>
            <Link to="/hours?log=1">Log hours</Link>
          </Button>
        </div>
        )}
      </div>
    </BentoCard>
  );
}
