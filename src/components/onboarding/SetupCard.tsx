import { useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { EDIT_GOAL_EVENT, goalNoteForPath, readStoredGoal } from "@/components/dashboard/goals";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CityPrompt } from "@/components/profile/NearbyOpenings";
import { encodeHeard, HEARD_CHIPS } from "@/lib/heardAbout";
import { normalizePath, PATH_CHOICES, type Path } from "@/lib/path";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { SETUP_LINE } from "./onboardingLogic";
import { useSetupCard, type SetupAnswers, type SetupCardState } from "./useSetupCard";

/**
 * The ONE setup prompt, on every page. It starts as a one-line "Two quick questions so results fit you · Answer" and opens in place
 * when tapped (the dashboard's very first visit starts open). Everything is optional and answers save as they are given.
 * Answering either question, Done, the X and Escape all end it for good; Settings has the same fields.
 */
export function SetupCardView({ state }: { state: SetupCardState }) {
  const { open, surface, profile, questions, close, answered, update, startExpanded } = state;
  const compact = surface === "sheet";
  const headingId = useId();
  const [chosen, setPath] = useState<Path | null>(null);
  const path = chosen ?? normalizePath(profile?.pre_med_track);
  const [picked, setPicked] = useState<SetupAnswers>({ path: false, city: false });
  const [savedCity, setSavedCity] = useState<string | null>(null);
  const [heardPick, setHeardPick] = useState<string | null>(null);
  const closing = useRef(false);
  const navigate = useNavigate();
  // Every surface starts as one line and opens when tapped, except the dashboard's first visit.
  const [tapped, setTapped] = useState(false);
  const expanded = tapped || startExpanded;
  // "Goal set to 2,000 hours for Pre-PA. Change": shown right where picking a path changed the goal.
  const [goalNote, setGoalNote] = useState<string | null>(null);

  if (!open || !profile) return null;

  const finish = async (status: "done" | "skipped") => {
    if (closing.current) return;
    closing.current = true;
    close(status, picked);
  };

  const pickPath = async (key: Path) => {
    const before = path;
    setPath(key);
    const ok = await update({ pre_med_track: key });
    if (!ok) return;
    setPicked((p) => ({ ...p, path: true }));
    answered({ path: true, city: false });
    setGoalNote(goalNoteForPath(key, profile.hours_goal ?? readStoredGoal(state.userId), before));
    trackFeature("onboarding", "path_selected", { path: key, surface });
  };

  const pickHeard = async (label: string, encoded: string | null) => {
    if (!encoded) return;
    const prev = heardPick;
    setHeardPick(label);
    const ok = await update({ heard_about: encoded, heard_about_at: new Date().toISOString() });
    if (!ok) setHeardPick(prev);
    else trackFeature("onboarding", "heard_selected", { surface });
  };

  if (!expanded) {
    return (
      <section
        aria-labelledby={headingId}
        className={cn("flex items-center gap-1 rounded-lg border border-border bg-surface pl-3.5 pr-1", compact ? "shadow-lg" : "mb-4")}
      >
        <button
          type="button"
          id={headingId}
          className="min-w-0 flex-1 truncate py-2.5 text-left text-ui text-foreground"
          aria-expanded={false}
          onClick={() => {
            setTapped(true);
            trackFeature("onboarding", "sheet_expanded", { surface });
          }}
        >
          {SETUP_LINE} · <span className="font-medium text-primary">Answer</span>
        </button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Close and skip setup" onClick={() => void finish("skipped")}>
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      onKeyDown={(e) => {
        // Escape inside the open "How did you hear" list only closes the list.
        if (e.key === "Escape" && !(e.target as HTMLElement).closest?.('[role="listbox"]')) void finish("skipped");
      }}
      className={cn(
        "rounded-lg border border-border bg-surface",
        compact ? "p-3.5 shadow-lg" : "mb-6 p-4 sm:p-5",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className={cn("font-semibold text-foreground", compact ? "text-ui" : "text-body")}>
            {SETUP_LINE}
          </h2>
          <p className="mt-0.5 text-meta text-muted-foreground">All optional. Each answer saves when you tap it.</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-1.5 -mt-1 h-8 w-8 shrink-0 text-muted-foreground"
          aria-label="Close and skip setup"
          onClick={() => void finish("skipped")}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      <div className={cn("mt-3 space-y-4", !compact && "sm:grid sm:grid-cols-2 sm:gap-6 sm:space-y-0")}>
        {questions.path && (
          <div className="space-y-1.5">
            <p id={`${headingId}-path`} className="text-meta font-medium text-foreground">What are you working toward?</p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-labelledby={`${headingId}-path`}>
              {PATH_CHOICES.map((c) => (
                <Button
                  key={c.key}
                  type="button"
                  size="sm"
                  variant={path === c.key ? "default" : "outline"}
                  aria-pressed={path === c.key}
                  className="h-9 min-w-0 px-2 text-ui"
                  onClick={() => void pickPath(c.key)}
                >
                  <span className="truncate">{c.label.replace(" student", "")}</span>
                </Button>
              ))}
            </div>
            <p role="status" className="min-h-[1rem] text-meta text-muted-foreground">
              {goalNote && (
                <>
                  {goalNote}{" "}
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      if (surface === "inline") window.dispatchEvent(new Event(EDIT_GOAL_EVENT));
                      else navigate("/dashboard#goal");
                    }}
                  >
                    Change
                  </button>
                </>
              )}
            </p>
          </div>
        )}
        {questions.city && (
          <div className="space-y-1.5">
            <Label htmlFor={`${headingId}-city`} className="text-meta font-medium text-foreground">
              Where should we look for openings?
            </Label>
            <CityPrompt
              id={`${headingId}-city`}
              onSave={async (c, st) => {
                const ok = await update({ city: c, state: st });
                if (ok) {
                  setSavedCity(`${c}, ${st}`);
                  setPicked((p) => ({ ...p, city: true }));
                  answered({ path: false, city: true });
                  trackFeature("onboarding", "city_set", { surface });
                }
                return ok;
              }}
            />
            <p role="status" className="min-h-[1rem] text-meta text-success">
              {savedCity ? `Saved. Openings near ${savedCity} come first.` : ""}
            </p>
          </div>
        )}
        {questions.heard && (
          <div className="space-y-1.5 sm:col-span-2">
            <p id={`${headingId}-heard`} className="text-meta font-medium text-foreground">How did you find ClinicalHours?</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${headingId}-heard`}>
              {HEARD_CHIPS.map((c) => (
                <Button
                  key={c.label}
                  type="button"
                  size="sm"
                  variant={heardPick === c.label ? "default" : "outline"}
                  aria-pressed={heardPick === c.label}
                  className="h-9 px-3 text-ui"
                  onClick={() => void pickHeard(c.label, encodeHeard(c.value))}
                >
                  {c.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-end gap-2">
        <Button type="button" size="sm" onClick={() => void finish("done")}>
          Done
        </Button>
      </div>
    </section>
  );
}

/** Inline card for the top of the dashboard. The page owns the state so other cards can step aside while it is up. */
export function InlineSetupCard({ state }: { state: SetupCardState }) {
  return <SetupCardView state={state} />;
}

/** Compact bottom card for pages a new account lands on after sign-up. Offset so it never covers the page's own actions. */
export function SetupSheet() {
  const state = useSetupCard("sheet");
  if (!state.open) return null;
  return (
    <div className="fixed inset-x-3 bottom-[10.5rem] z-40 sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-[22rem]">
      <SetupCardView state={state} />
    </div>
  );
}

export default SetupSheet;
