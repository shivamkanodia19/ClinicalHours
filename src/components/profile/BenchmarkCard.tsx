import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { trackFeature } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { benchmarkView, advisorTargets, type BenchmarkData } from "./profileLogic";
import { normalizePath } from "@/lib/path";
import { formatHours, goalReachedText, useHoursGoal } from "@/components/dashboard/goals";
import { SignInPrompt } from "./SignInPrompt";
import { useStudentProfile } from "./useStudentProfile";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

/** Class-year hours benchmark. Falls back to common advisor targets while the cohort is small. */
export function BenchmarkCard({ className, totalHours }: { className?: string; /** The dashboard's own total, so this card never disagrees with the hours card. */ totalHours?: number }) {
  const { canEdit, userId, update, profile, isLoading: profileLoading } = useStudentProfile();
  const qc = useQueryClient();
  const { goal } = useHoursGoal();
  // The graduation year is part of the key: changing it in Settings or here refreshes the benchmark without a reload.
  const key = ["hours-benchmark", userId, profile?.graduation_year ?? null] as const;

  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    enabled: canEdit,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<BenchmarkData> => {
      const { data, error } = await supabase.rpc("student_hours_benchmark");
      if (error) throw error;
      return (data ?? {}) as BenchmarkData;
    },
  });

  if (!canEdit) {
    return (
      <section className={className} aria-labelledby="bench-h">
        <h2 id="bench-h" className="font-sans text-h4 font-semibold text-foreground">Class benchmark</h2>
        <SignInPrompt>See how your hours compare with your class year.</SignInPrompt>
      </section>
    );
  }
  if (isLoading || profileLoading) return null;

  const targets = advisorTargets(normalizePath(profile?.pre_med_track));
  // The profile is the source of truth for the year: the cached RPC result can predate a year saved moments ago.
  const merged = data ? { ...data, graduation_year: profile?.graduation_year ?? data.graduation_year ?? null, ...(totalHours != null ? { my_hours: totalHours } : {}) } : data;
  const view = isError ? null : benchmarkView(merged, 0, targets?.bands);

  const setYear = async (y: number) => {
    const ok = await update({ graduation_year: y });
    if (!ok) return;
    trackFeature("profile", "field_saved", { field: "graduation_year" });
    await qc.invalidateQueries({ queryKey: ["hours-benchmark", userId] });
  };

  return (
    <section className={cn("space-y-1.5", className)} aria-labelledby="bench-h">
      <h2 id="bench-h" className="font-sans text-h4 font-semibold text-foreground">Class benchmark</h2>
      {!view ? (
        <p className="text-ui text-muted-foreground">Could not load the benchmark right now.</p>
      ) : view.kind === "need_year" && !profile?.application_cycle ? (
        // The application year tile on the hours card already asks a year question. One line pointing at Settings, not a second picker.
        <p className="text-ui text-muted-foreground">
          <Link to="/settings" className="link">Set your graduation year in Settings</Link> to see how your hours compare.
        </p>
      ) : view.kind === "need_year" ? (
        <div className="space-y-1.5">
          <p className="text-ui text-muted-foreground">Pick your graduation year to see how your hours compare.</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Graduation year">
            {getGraduationYears(new Date(), profile?.graduation_year).map((y) => (
              <Button key={y} type="button" variant="outline" size="sm" className="h-7 px-2.5 text-meta" onClick={() => setYear(y)}>
                {y}
              </Button>
            ))}
          </div>
        </div>
      ) : view.kind === "cohort" ? (
        <p className="text-ui text-foreground">
          You're ahead of <span className="font-semibold tabular-nums">{view.percentile}%</span> of Class of {view.classYear} on ClinicalHours
          {view.median != null ? ` (median ${formatHours(view.median)} hrs)` : ""}.
        </p>
      ) : (
        <div className="space-y-1">
          <p className="text-ui text-foreground">
            {view.hours >= goal ? (
              goalReachedText(view.hours, goal)
            ) : (
              <>
                <span className="font-semibold tabular-nums">{formatHours(view.hours)}</span> hrs logged. {formatHours(goal - view.hours)} more to reach your {goal}-hour goal.
              </>
            )}
          </p>
          {targets ? (
            <>
              <ul className="flex flex-wrap gap-1.5" aria-label={`Common advisor targets, ${targets.unit}`}>
                {targets.bands.map((b) => (
                  <li
                    key={b}
                    className={cn(
                      "rounded-sm px-1.5 py-0.5 text-meta tabular-nums",
                      view.hours >= b ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {formatHours(b)} hrs
                  </li>
                ))}
              </ul>
              <p className="text-meta text-muted-foreground">
                These are common advisor targets for {targets.unit}, shown for reference. They are not your goal. Class comparison appears once enough classmates log hours.
              </p>
            </>
          ) : (
            <p className="text-meta text-muted-foreground">Class comparison appears once enough classmates log hours.</p>
          )}
        </div>
      )}
    </section>
  );
}

export default BenchmarkCard;
