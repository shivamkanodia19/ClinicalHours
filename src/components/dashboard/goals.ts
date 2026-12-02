import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { HourEntry } from "./types";
import { parseDay } from "./types";

const GOAL_KEY = "ch_hours_goal";
const APPLY_YEAR_KEY = "ch_apply_year";
export const DEFAULT_HOURS_GOAL = 150;

function readInt(key: string): number | null {
  try {
    const raw = localStorage.getItem(key);
    const n = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeInt(key: string, value: number | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    // storage unavailable: keep in memory only
  }
}

export function readHoursGoal(): number {
  const g = readInt(GOAL_KEY);
  return g && g > 0 ? g : DEFAULT_HOURS_GOAL;
}

export function readApplyYear(): number | null {
  const y = readInt(APPLY_YEAR_KEY);
  return y && y >= 2024 ? y : null;
}

export function writeApplyYear(year: number | null) {
  writeInt(APPLY_YEAR_KEY, year);
}

/**
 * Application year for the signed-in student lives in profiles.application_cycle; localStorage
 * is the guest fallback and a cache so the dashboard can read it synchronously.
 */
export async function fetchApplyYear(userId: string): Promise<number | null> {
  const { data, error } = await supabase.from("profiles").select("application_cycle").eq("id", userId).maybeSingle();
  if (error) return readApplyYear();
  const y = data?.application_cycle && data.application_cycle >= 2024 ? data.application_cycle : null;
  // Keep the cache in step with the account, but never wipe a guest-chosen year for a signed-in user with none.
  if (y) writeApplyYear(y);
  return y ?? readApplyYear();
}

/** Writes localStorage always and profiles.application_cycle when signed in. Resolves false if the DB write failed. */
export async function saveApplyYear(userId: string | null | undefined, year: number | null): Promise<boolean> {
  writeApplyYear(year);
  if (!userId) return true;
  const { error } = await supabase.from("profiles").update({ application_cycle: year }).eq("id", userId);
  return !error;
}

/** Application year (account value when signed in, localStorage for guests), with a setter. */
export function useApplyYear() {
  const { user, isGuest } = useAuth();
  const userId = !isGuest ? user?.id : undefined;
  const [year, setYearState] = useState<number | null>(() => readApplyYear());
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void fetchApplyYear(userId).then((y) => {
      if (!cancelled) setYearState(y);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  const setYear = useCallback(
    async (y: number | null) => {
      const prev = year;
      setYearState(y);
      const ok = await saveApplyYear(userId, y);
      if (!ok) setYearState(prev);
      return ok;
    },
    [userId, year],
  );
  return { applyYear: year, setApplyYear: setYear };
}

/** Per-browser hours goal (localStorage), with a setter. */
export function useHoursGoal() {
  const [goal, setGoalState] = useState<number>(() => readHoursGoal());
  const setGoal = useCallback((g: number) => {
    if (!Number.isFinite(g) || g <= 0) return;
    const v = Math.min(Math.round(g), 9999);
    setGoalState(v);
    writeInt(GOAL_KEY, v);
  }, []);
  return { goal, setGoal };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfWeek(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}

/** Hours per weekday (Mon..Sun) for the current week. */
export function hoursThisWeek(entries: HourEntry[]): number[] {
  const start = startOfWeek().getTime();
  const days = new Array(7).fill(0);
  for (const e of entries) {
    const t = parseDay(e.date).getTime();
    const idx = Math.floor((t - start) / DAY_MS);
    if (idx >= 0 && idx < 7) days[idx] += e.hours;
  }
  return days;
}

/** Average hours per week over the last `weeks` full weeks plus this one. */
export function recentWeeklyPace(entries: HourEntry[], weeks = 4): number {
  const since = startOfWeek().getTime() - (weeks - 1) * 7 * DAY_MS;
  const sum = entries.reduce((s, e) => (parseDay(e.date).getTime() >= since ? s + e.hours : s), 0);
  return sum / weeks;
}

/** Weeks until AMCAS opens (~June 1) in the given year. */
export function weeksUntilCycle(applyYear: number): number {
  const target = new Date(applyYear, 5, 1).getTime();
  return Math.max(0, Math.ceil((target - Date.now()) / (7 * DAY_MS)));
}

export function formatHours(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export const MAX_HOURS_GOAL = 9999;

export type GoalParse = { ok: true; value: number; alreadyPassed: boolean } | { ok: false; error: string };

/**
 * Validates what the student typed in the goal editor. A goal below the hours already logged is allowed
 * (`alreadyPassed`), but zero, negative, blank and non-numeric input is an error the UI must show.
 */
export function parseGoalInput(raw: string, totalHours: number): GoalParse {
  const text = raw.trim();
  const n = text === "" ? NaN : Number(text);
  if (!Number.isFinite(n)) return { ok: false, error: "Enter a number of hours, like 150." };
  if (n < 1) return { ok: false, error: "Goal must be at least 1 hour." };
  if (n > MAX_HOURS_GOAL) return { ok: false, error: `Goal can be at most ${MAX_HOURS_GOAL} hours.` };
  const value = Math.round(n);
  return { ok: true, value, alreadyPassed: totalHours > value };
}

/** "1 hr" / "2 hrs" / "1.5 hrs". */
export function hoursLabel(n: number): string {
  const f = formatHours(n);
  return `${f} ${f === "1" ? "hr" : "hrs"}`;
}

/** Hours per week, singular at exactly 1. */
export function perWeekLabel(n: number): string {
  return `${hoursLabel(n)}/wk`;
}

/** Progress as a percent string. Any progress under 1% reads "<1%", never "0%". */
export function formatPercent(hours: number, goal: number): string {
  if (!(goal > 0) || !(hours > 0)) return "0%";
  const p = Math.min(hours / goal, 1) * 100;
  return p < 1 ? "<1%" : `${Math.round(p)}%`;
}
