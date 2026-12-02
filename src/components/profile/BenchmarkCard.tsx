import { useQuery, useQueryClient } from "@tanstack/react-query";
import { trackFeature } from "@/lib/tracking";
import { Button } from "@/components/ui/button";
import { getGraduationYears } from "@/lib/data/graduationYears";
import { benchmarkView, ADVISOR_BANDS, type BenchmarkData } from "./profileLogic";
import { formatHours, useHoursGoal } from "@/components/dashboard/goals";
import { SignInPrompt } from "./SignInPrompt";
import { useStudentProfile } from "./useStudentProfile";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

/** Class-year hours benchmark. Falls back to common advisor targets while the cohort is small. */
export function BenchmarkCard({ className }: { className?: string }) {
  const { canEdit, userId, update, isLoading: profileLoading } = useStudentProfile();
  const qc = useQueryClient();
  const { goal } = useHoursGoal();
  const key = ["hours-benchmark", userId] as const;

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

  const view = isError ? null : benchmarkView(data);

  const setYear = async (y: number) => {
    const ok = await update({ graduation_year: y });
    if (!ok) return;
    trackFeature("profile", "field_saved", { field: "graduation_year" });
    await qc.invalidateQueries({ queryKey: key });
  };

  return (
    <section className={cn("space-y-1.5", className)} aria-labelledby="bench-h">
      <h2 id="bench-h" className="font-sans text-h4 font-semibold text-foreground">Class benchmark</h2>
      {!view ? (
        <p className="text-ui text-muted-foreground">Could not load the benchmark right now.</p>
      ) : view.kind === "need_year" ? (
        <div className="space-y-1.5">
          <p className="text-ui text-muted-foreground">Pick your graduation year to see how your hours compare.</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Graduation year">
            {getGraduationYears().slice(0, 8).map((y) => (
              <Button key={y} type="button" variant="outline" size="sm" className="h-7 px-2.5 text-meta" onClick={() => setYear(y)}>
                {y}
              </Button>
            ))}
          </div>
        </div>
      ) : view.kind === "cohort" ? (
        <p className="text-ui text-foreground">
          You're ahead of <span className="font-semibold tabular-nums">{view.percentile}%</span> of Class of {view.classYear} on ClinicalHours
          {view.median != null ? ` (median ${Math.round(view.median)} hrs)` : ""}.
        </p>
      ) : (
        <div className="space-y-1">
          <p className="text-ui text-foreground">
            <span className="font-semibold tabular-nums">{view.hours}</span> hrs logged
            {view.hours >= goal ? `. You have reached your ${goal}-hour goal.` : `. ${formatHours(goal - view.hours)} more to reach your ${goal}-hour goal.`}
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Common advisor targets">
            {ADVISOR_BANDS.map((b) => (
              <li
                key={b}
                className={cn(
                  "rounded-sm px-1.5 py-0.5 text-meta tabular-nums",
                  view.hours >= b ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
                )}
              >
                {b} hrs
              </li>
            ))}
          </ul>
          <p className="text-meta text-muted-foreground">These are common advisor targets, shown for reference. They are not your goal. Class comparison appears once enough classmates log hours.</p>
        </div>
      )}
    </section>
  );
}

export default BenchmarkCard;
