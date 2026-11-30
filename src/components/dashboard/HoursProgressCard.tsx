import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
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

/** The one real card on the Dashboard: total, ring, plain stat lines and the "Log hours" action. */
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
            <span className="mt-1 text-meta text-muted-foreground tabular-nums">of {goal} hrs</span>
          </div>
          <span className="sr-only">
            {formatHours(totalHours)} of {goal} hour goal logged ({Math.round(pct * 100)}%)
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
                    className="h-8 w-20 rounded-md border border-border-strong bg-surface px-2 text-right text-ui tabular-nums text-foreground"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={commit}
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
                    setEditing(true);
                  }}
                  className="group inline-flex items-center gap-1.5 rounded-sm font-semibold tabular-nums text-foreground"
                >
                  {goal} hrs
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
                  <span className="sr-only">Edit goal</span>
                </button>
              )}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Left to go</dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {remaining > 0 ? `${formatHours(remaining)} hrs` : "Goal reached"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">Your pace, last 4 weeks</dt>
            <dd className="font-semibold tabular-nums text-foreground">{formatHours(pace)} hrs/wk</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">{applyYear ? `Needed to hit it by June ${applyYear}` : "Application year"}</dt>
            <dd>
              {needed !== null ? (
                <span className={cn("font-semibold tabular-nums", onTrack ? "text-success" : "text-warning")}>
                  {formatHours(needed)} hrs/wk
                  <span className="sr-only">{onTrack ? " (you're on pace)" : " (you're behind pace)"}</span>
                </span>
              ) : applyYear ? (
                <span className="font-semibold text-foreground">{remaining > 0 ? "Cycle open" : "On track"}</span>
              ) : (
                <Link to="/settings?tab=academic" className="link font-medium">
                  Set your year
                </Link>
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-[48ch] text-meta text-muted-foreground">
          {totalHours === 0
            ? "Log a shift the day you do it. The details are gone by Friday."
            : onTrack === false
              ? "You're a bit behind the pace you set. One extra shift a month closes most of the gap."
              : "Each entry keeps the date, place and what you did, which is what AMCAS asks for later."}
        </p>
        <Button asChild className="shrink-0 self-start sm:self-auto">
          <Link to="/hours?log=1">Log hours</Link>
        </Button>
      </div>
    </BentoCard>
  );
}
