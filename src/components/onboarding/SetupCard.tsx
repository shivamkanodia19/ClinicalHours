import { useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CityPrompt } from "@/components/profile/NearbyOpenings";
import { normalizePath, PATH_CHOICES, type Path } from "@/lib/path";
import { HeardAboutField } from "@/components/feedback/HeardAboutField";
import { EMPTY_HEARD, encodeHeard, type HeardValue } from "@/lib/heardAbout";
import { trackFeature } from "@/lib/tracking";
import { cn } from "@/lib/utils";
import { useSetupCard, type SetupAnswers, type SetupCardState } from "./useSetupCard";

/**
 * One short screen, everything optional: tap a path, pick a city. Answers save as they are given. "Skip for now",
 * the X and Escape all close it and keep what was picked. Inline on the dashboard; compact on listing pages.
 */
export function SetupCardView({ state }: { state: SetupCardState }) {
  const { open, surface, profile, questions, close, update } = state;
  const compact = surface === "sheet";
  const headingId = useId();
  const heardId = useId();
  const [chosen, setPath] = useState<Path | null>(null);
  const path = chosen ?? normalizePath(profile?.pre_med_track);
  const [picked, setPicked] = useState<SetupAnswers>({ path: false, city: false });
  const [savedCity, setSavedCity] = useState<string | null>(null);
  const [heard, setHeard] = useState<HeardValue>(EMPTY_HEARD);
  const askHeard = !compact && !!profile && !profile.heard_about;
  const closing = useRef(false);

  if (!open || !profile) return null;

  const finish = async (status: "done" | "skipped") => {
    if (closing.current) return;
    closing.current = true;
    const h = askHeard ? encodeHeard(heard) : null;
    if (h) await update({ heard_about: h, heard_about_at: new Date().toISOString() });
    close(status, picked);
  };

  const pickPath = async (key: Path) => {
    setPath(key);
    const ok = await update({ pre_med_track: key });
    if (!ok) return;
    setPicked((p) => ({ ...p, path: true }));
    trackFeature("onboarding", "path_selected", { path: key, surface });
  };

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
            Two quick questions so results fit you
          </h2>
          <p className="mt-0.5 text-meta text-muted-foreground">Both optional. Each answer saves when you tap it.</p>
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
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${headingId}-path`}>
              {PATH_CHOICES.map((c) => (
                <Button
                  key={c.key}
                  type="button"
                  size="sm"
                  variant={path === c.key ? "default" : "outline"}
                  aria-pressed={path === c.key}
                  className="h-9 px-3 text-ui"
                  onClick={() => void pickPath(c.key)}
                >
                  {c.label}
                </Button>
              ))}
            </div>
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
      </div>

      {askHeard && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Label htmlFor={heardId} className="text-meta font-normal text-muted-foreground">
            How did you hear about us? (optional)
          </Label>
          <HeardAboutField id={heardId} value={heard} onChange={setHeard} />
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => void finish("skipped")}>
          Skip for now
        </Button>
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
