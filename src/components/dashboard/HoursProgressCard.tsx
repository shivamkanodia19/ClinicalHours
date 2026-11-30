import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil, Target, TrendingDown, TrendingUp } from "lucide-react";
import { BentoCard } from "./BentoCard";
import { formatHours, readApplyYear, recentWeeklyPace, useHoursGoal, weeksUntilCycle } from "./goals";
import type { HourEntry } from "./types";
import { cn } from "@/lib/utils";

interface HoursProgressCardProps {
  totalHours: number;
  entries: HourEntry[];
  className?: string;
}

const R = 52;
const C = 2 * Math.PI * R;

export function HoursProgressCard({ totalHours, entries, className }: HoursProgressCardProps) {
  const { goal, setGoal } = useHoursGoal();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  const inputRef = useRef<HTMLInputElement>(null);
  const applyYear = useMemo(() => readApplyYear(), []);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const pct = goal > 0 ? Math.min(totalHours / goal, 1) : 0;
  const remaining = Math.max(goal - totalHours, 0);
  const pace = useMemo(() => recentWeeklyPace(entries), [entries]);

  const weeksLeft = applyYear ? weeksUntilCycle(applyYear) : null;
  const needed = weeksLeft && weeksLeft > 0 ? remaining / weeksLeft : null;
  const onTrack = needed !== null ? pace >= needed : null;

  const commit = () => {
    const n = parseInt(draft, 10);
    if (Number.isFinite(n) && n > 0) setGoal(n);
    else setDraft(String(goal));
    setEditing(false);
  };

  return (
    <BentoCard title="Clinical hours" icon={Target} className={className}>
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <div className="relative h-[132px] w-[132px] shrink-0">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="60" cy="60" r={R} fill="none" stroke="hsl(var(--border-strong))" strokeWidth="9" />
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
              className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-3xl font-bold tabular-nums text-foreground">{formatHours(totalHours)}</span>
            <span className="text-xs text-muted-foreground">of {goal} hrs</span>
          </div>
          <span className="sr-only">
            {formatHours(totalHours)} of {goal} hour goal logged ({Math.round(pct * 100)}%)
          </span>
        </div>

        <dl className="grid w-full flex-1 grid-cols-2 gap-x-4 gap-y-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Goal</dt>
            <dd className="mt-1">
              {editing ? (
                <span className="flex items-center gap-1">
                  <input
                    ref={inputRef}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={9999}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commit();
                      if (e.key === "Escape") {
                        setDraft(String(goal));
                        setEditing(false);
                      }
                    }}
                    aria-label="Hours goal"
                    className="h-8 w-20 rounded-md border border-border-strong bg-surface-raised px-2 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={commit}
                    className="rounded-md p-1 text-brand-soft hover:bg-surface-raised"
                    aria-label="Save goal"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(String(goal));
                    setEditing(true);
                  }}
                  className="group inline-flex items-center gap-1.5 rounded-md font-semibold tabular-nums text-foreground hover:text-brand-soft"
                >
                  {goal} hrs
                  <Pencil className="h-3 w-3 text-muted-foreground group-hover:text-brand-soft" aria-hidden="true" />
                  <span className="sr-only">Edit goal</span>
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">To go</dt>
            <dd className="mt-1 font-semibold tabular-nums text-foreground">
              {remaining > 0 ? `${formatHours(remaining)} hrs` : "Goal reached"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Your pace</dt>
            <dd className="mt-1 font-semibold tabular-nums text-foreground">
              {formatHours(pace)} <span className="font-normal text-muted-foreground">hrs/wk</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{applyYear ? `Needed by June ${applyYear}` : "Target cycle"}</dt>
            <dd className="mt-1">
              {needed !== null ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 font-semibold tabular-nums",
                    onTrack ? "text-success" : "text-warning",
                  )}
                >
                  {onTrack ? <TrendingUp className="h-3.5 w-3.5" aria-hidden /> : <TrendingDown className="h-3.5 w-3.5" aria-hidden />}
                  {formatHours(needed)} hrs/wk
                </span>
              ) : applyYear ? (
                <span className="font-semibold text-foreground">{remaining > 0 ? "Cycle open" : "On track"}</span>
              ) : (
                <Link to="/settings?tab=academic" className="text-sm font-medium text-brand-soft hover:underline">
                  Set year
                </Link>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none"
            style={{ width: `${pct * 100}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {totalHours === 0
            ? "Most competitive applicants document 100 to 200+ clinical hours."
            : onTrack === false
              ? "A little behind the pace you need. One extra shift a month closes the gap."
              : "Every logged session becomes material for your AMCAS Work & Activities."}
        </p>
      </div>
    </BentoCard>
  );
}
