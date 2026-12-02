import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { HourEntry } from "./types";
import { parseDay } from "./types";
import { defaultGoalForPath, normalizePath, type Path } from "@/lib/path";
import { useStudentProfile } from "@/components/profile/useStudentProfile";

const GOAL_KEY = "ch_hours_goal";
const GOAL_DIRTY_KEY = "ch_hours_goal_unsynced";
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

// Every useHoursGoal() instance (hours card, benchmark, ...) re-reads this browser's goal when any of them changes it.
const goalListeners = new Set<() => void>();
const subscribeGoal = (cb: () => void) => {
  goalListeners.add(cb);
  return () => {
    goalListeners.delete(cb);
  };
};
const notifyGoal = () => goalListeners.forEach((cb) => cb());

/** The goal the student set on this browser, or null when they never did. */
export function readStoredGoal(): number | null {
  const g = readInt(GOAL_KEY);
  return g && g > 0 ? g : null;
}

/** A goal the student set always wins. The path default only fills in when none was set. */
export function readHoursGoal(path?: Path | null): number {
  return readStoredGoal() ?? (path ? defaultGoalForPath(path) : DEFAULT_HOURS_GOAL);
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

export interface GoalInputs {
  /** profiles.hours_goal; null when never set. */
  profileGoal: number | null | undefined;
  /** The goal saved in this browser, or null. */
  storedGoal: number | null;
  /** This browser's goal was typed but the account write has not been confirmed (reload or failure mid-save). */
  storedUnsynced?: boolean;
  path: Path | null;
}

/**
 * Resolution order: the account value (signed in) wins, then this browser's saved goal, then the
 * path default. `syncUp` is true when the account has no goal yet but this browser does, so the
 * browser's goal should be written to the account once.
 */
export function resolveHoursGoal({ profileGoal, storedGoal, storedUnsynced, path }: GoalInputs): { goal: number; syncUp: boolean } {
  // A goal typed here but never confirmed by the account beats the older account value, so a reload mid-save keeps it.
  if (storedUnsynced && storedGoal && profileGoal !== undefined && profileGoal !== storedGoal) return { goal: storedGoal, syncUp: true };
  if (profileGoal && profileGoal > 0) return { goal: profileGoal, syncUp: false };
  if (storedGoal) return { goal: storedGoal, syncUp: profileGoal === null };
  return { goal: defaultGoalForPath(path), syncUp: false };
}

/**
 * Hours goal. Signed-in students: profiles.hours_goal (follows them across devices), migrating a
 * goal saved in this browser up once. Guests: localStorage. Neither set: the path default.
 */
export function useHoursGoal() {
  const { profile, canEdit, update } = useStudentProfile();
  const path = normalizePath(profile?.pre_med_track);
  const stored = useSyncExternalStore(subscribeGoal, readStoredGoal, () => null);
  const unsynced = useSyncExternalStore(subscribeGoal, () => readInt(GOAL_DIRTY_KEY) === 1, () => false);
  // undefined while the profile is loading or for guests; null once loaded with no goal set.
  const profileGoal = canEdit && profile ? profile.hours_goal ?? null : undefined;
  const { goal, syncUp } = resolveHoursGoal({ profileGoal, storedGoal: stored, storedUnsynced: unsynced, path });

  const synced = useRef<string | null>(null);
  useEffect(() => {
    if (!syncUp || !profile || synced.current === profile.id) return;
    synced.current = profile.id;
    void update({ hours_goal: goal }).then((ok) => {
      if (ok) {
        writeInt(GOAL_DIRTY_KEY, null);
        notifyGoal();
      }
    });
  }, [syncUp, profile, goal, update]);

  /**
   * Saves the goal. Resolves true once the account write is confirmed (always true for guests). On failure the
   * previous goal comes back and `update` has already shown the error toast.
   */
  const setGoal = useCallback(
    async (g: number): Promise<boolean> => {
      if (!Number.isFinite(g) || g <= 0) return false;
      const v = Math.min(Math.round(g), 9999);
      const prev = readStoredGoal();
      writeInt(GOAL_KEY, v);
      if (!canEdit) {
        notifyGoal();
        return true;
      }
      writeInt(GOAL_DIRTY_KEY, 1);
      notifyGoal();
      const ok = await update({ hours_goal: v });
      if (ok) writeInt(GOAL_DIRTY_KEY, null);
      else {
        writeInt(GOAL_KEY, prev);
        writeInt(GOAL_DIRTY_KEY, null);
      }
      notifyGoal();
      return ok;
    },
    [canEdit, update],
  );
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
  if (!Number.isFinite(n)) return { ok: false, error: "Enter a number of hours" };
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

export type PaceStatus =
  | { kind: "no_deadline" }
  | { kind: "goal_reached" }
  | { kind: "deadline_passed" }
  | { kind: "no_recent"; needed: number; weeksLeft: number }
  | { kind: "on_pace"; needed: number; weeksLeft: number; projected: number }
  | { kind: "behind"; needed: number; weeksLeft: number; projected: number };

/** The deadline date the pace is measured against: June 1 of the application year (AMCAS opens then). */
export function deadlineDate(applyYear: number): Date {
  return new Date(applyYear, 5, 1);
}

export function formatDeadline(applyYear: number): string {
  return deadlineDate(applyYear).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Pace verdict for the hours card. "Behind" needs a deadline, hours still to go, at least some recent
 * hours, and a recent rate strictly below the needed rate (compared at the 0.1 hr/wk precision the card shows,
 * so two equal-looking numbers are never "behind"). With no recent hours there is no pace to judge.
 */
export function paceStatus(args: { totalHours: number; goal: number; recentPace: number; applyYear: number | null; now?: Date }): PaceStatus {
  const { totalHours, goal, recentPace, applyYear } = args;
  if (!applyYear) return { kind: "no_deadline" };
  const remaining = Math.max(goal - totalHours, 0);
  if (remaining <= 0) return { kind: "goal_reached" };
  const now = args.now ?? new Date();
  const weeksLeft = Math.max(0, Math.ceil((deadlineDate(applyYear).getTime() - now.getTime()) / (7 * DAY_MS)));
  if (weeksLeft <= 0) return { kind: "deadline_passed" };
  const needed = remaining / weeksLeft;
  const projected = totalHours + recentPace * weeksLeft;
  if (!(recentPace > 0)) return { kind: "no_recent", needed, weeksLeft };
  return round1(recentPace) < round1(needed)
    ? { kind: "behind", needed, weeksLeft, projected }
    : { kind: "on_pace", needed, weeksLeft, projected };
}

/** "Goal reached: 4.5 hours logged (goal 3)". One wording for every card that says the goal is met. */
export function goalReachedText(totalHours: number, goal: number): string {
  return `Goal reached: ${formatHours(totalHours)} hours logged (goal ${formatHours(goal)})`;
}

/** Status line under the ring. A goal below the logged hours reads as reached, never "5 of 3 hour goal (100%)". */
export function goalProgressText(totalHours: number, goal: number): string {
  if (totalHours >= goal) return goalReachedText(totalHours, goal);
  return `${formatHours(totalHours)} of ${formatHours(goal)} hour goal logged (${formatPercent(totalHours, goal)})`;
}
