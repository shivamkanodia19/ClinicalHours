import { describe, expect, it } from "vitest";
import { promptIndexForDay, reflectionPrompts } from "./prompts";
import { careerGoalPhrase } from "@/lib/path";

const all = (path: Parameters<typeof reflectionPrompts>[0]) => reflectionPrompts(path).map((p) => p.text).join("\n");

describe("journal prompts follow the path", () => {
  it("only pre-med talks about becoming a physician", () => {
    expect(all("pre_med")).toContain("become a physician");
    for (const path of ["pre_pa", "pre_nursing", "pre_dental", "high_school", "other", null] as const) {
      expect(all(path)).not.toMatch(/physician/i);
    }
  });
  it("names the student's own goal", () => {
    expect(all("pre_pa")).toContain("become a PA");
    expect(all("pre_nursing")).toContain("become a nurse");
    expect(careerGoalPhrase(null)).toBe("work in health care");
    expect(all(null)).toContain("work in health care");
  });
  it("never says 'medicine' where care is meant", () => {
    expect(all("pre_nursing")).not.toMatch(/about medicine/);
  });
  it("keeps ten prompts and a stable daily index", () => {
    expect(reflectionPrompts("pre_pa")).toHaveLength(10);
    expect(promptIndexForDay(new Date(2026, 11, 2))).toBe(promptIndexForDay(new Date(2026, 11, 2, 23, 59)));
  });
});
