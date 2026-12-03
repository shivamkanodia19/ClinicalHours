// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_RUNNING_LINE, CHECK_SLOW_LINE, REPORT_INSERT_COLUMNS, checkedStampLine, denialLine, reportInsertRow, surveySkipFresh,
} from "./logic";
import { readCheckStamp, rememberSurveySkip, surveySkipped, writeCheckStamp } from "./storage";
import { SHEET_REVEAL_MS, sheetRevealDelay } from "@/components/onboarding/onboardingLogic";
import { goalNoteForPath } from "@/components/dashboard/goals";

function stubStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  });
}

const migration = (name: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", name), "utf8");

describe("survey insert vs the table grants", () => {
  const original = migration("20261214000100_listing_stickiness.sql");
  const granted = /GRANT INSERT \(([^)]*)\) ON public\.listing_reports TO authenticated/i.exec(original)![1].split(",").map((c) => c.trim());

  it("only sends granted columns", () => {
    const row = reportInsertRow("opp-1", "taking_volunteers", "yes");
    for (const k of Object.keys(row)) expect(granted).toContain(k);
    expect(REPORT_INSERT_COLUMNS.slice().sort()).toEqual(granted.slice().sort());
  });

  it("the fix migration reads counts through a security definer helper, not the table being inserted into", () => {
    const fix = migration("20261215000200_r5_fixes.sql");
    expect(fix).toMatch(/listing_reports_recent_count/);
    expect(fix).toMatch(/security definer/i);
    const policy = /create policy listing_reports_owner_insert[\s\S]*?;/i.exec(fix)![0];
    expect(policy).toMatch(/listing_reports_recent_count/);
    expect(policy).not.toMatch(/from public\.listing_reports/i);
  });
});

describe("check copy", () => {
  it("running and slow lines", () => {
    expect(CHECK_RUNNING_LINE).toBe("Reading their site… this can take up to 20 seconds");
    expect(CHECK_SLOW_LINE).toBe("Still working… we'll show the result here when it's done");
  });
  it("stamp line replaces the button text", () => {
    const line = checkedStampLine(new Date(2026, 11, 2, 15, 5), new Date(2026, 11, 2, 16, 0));
    expect(line).toMatch(/^Checked today at .*3:05.*\. You can check again tomorrow\.$/);
    expect(checkedStampLine(null)).toBe("Checked today. You can check again tomorrow.");
    // a check from yesterday evening: the 24 h limit ends this evening
    expect(checkedStampLine(new Date(2026, 11, 1, 18, 30), new Date(2026, 11, 2, 9, 0))).toMatch(/^Checked yesterday at .*6:30.*\. You can check again after .*6:30.* today\.$/);
  });
  it("caps say exactly why and when", () => {
    expect(denialLine("requester_hour", undefined)).toMatch(/this hour.*about an hour/);
    expect(denialLine("requester_day", undefined)).toMatch(/today.*tomorrow/);
    expect(denialLine("global_hour", undefined)).toMatch(/our limit.*hour/);
    expect(denialLine("global_day", undefined)).toMatch(/our limit.*tomorrow/);
    expect(denialLine("paused", "Checks are paused.")).toBe("Checks are paused.");
    expect(denialLine(undefined, undefined)).toMatch(/couldn't run/);
  });
});

describe("survey skip memory", () => {
  const DAY = 86_400_000;
  beforeEach(stubStorage);
  it("fresh for 30 days only", () => {
    const t = 1_000_000_000_000;
    expect(surveySkipFresh(t, t + 29 * DAY)).toBe(true);
    expect(surveySkipFresh(t, t + 31 * DAY)).toBe(false);
    expect(surveySkipFresh(null)).toBe(false);
  });
  it("is remembered per listing", () => {
    rememberSurveySkip("a");
    expect(surveySkipped("a")).toBe(true);
    expect(surveySkipped("b")).toBe(false);
    expect(surveySkipped("a", Date.now() + 31 * DAY)).toBe(false);
  });
});

describe("check stamp", () => {
  beforeEach(stubStorage);
  it("holds for today and not tomorrow", () => {
    const at = new Date(2026, 11, 2, 9, 30);
    writeCheckStamp("a", at);
    expect(readCheckStamp("a", new Date(2026, 11, 2, 23, 0))?.at?.getTime()).toBe(at.getTime());
    expect(readCheckStamp("a", new Date(2026, 11, 3, 0, 5))).toBeNull();
    expect(readCheckStamp("b", at)).toBeNull();
  });
  it("keeps an unknown time as null", () => {
    writeCheckStamp("a", null);
    expect(readCheckStamp("a")).toEqual({ at: null });
  });
});

describe("setup sheet timing and goal note", () => {
  it("waits 20 seconds, or shows at once after a first action", () => {
    expect(sheetRevealDelay(false)).toBe(SHEET_REVEAL_MS);
    expect(SHEET_REVEAL_MS).toBe(20000);
    expect(sheetRevealDelay(true)).toBe(0);
  });
  it("goal note names the default and hides for a custom goal", () => {
    expect(goalNoteForPath("pre_pa", null)).toBe("Goal set to 2,000 hours for Pre-PA.");
    expect(goalNoteForPath("pre_pa", 500)).toBeNull();
    expect(goalNoteForPath(null, null)).toBeNull();
    // round 7: nothing changed (no path was 150, Other is 150), so nothing is said
    expect(goalNoteForPath("other", null, null)).toBeNull();
    expect(goalNoteForPath("pre_pa", null, "pre_med")).toBe("Goal set to 2,000 hours for Pre-PA.");
    expect(goalNoteForPath("pre_pa", null, "pre_pa")).toBeNull();
  });
});
