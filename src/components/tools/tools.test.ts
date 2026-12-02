import { describe, expect, it } from "vitest";
import { TOOLS, toolsForPath } from "./tools";

describe("toolsForPath", () => {
  it("leaves the tool list alone for MD applicants", () => {
    expect(toolsForPath(TOOLS, "AMCAS", true)).toBe(TOOLS);
  });
  it("names the student's own service and puts MD-only tools last, labelled", () => {
    const list = toolsForPath(TOOLS, "CASPA", false);
    expect(list.find((t) => t.id === "hours")?.tagline).toContain("CASPA");
    expect(list.find((t) => t.id === "costs")?.tagline).not.toMatch(/MCAT/);
    const mdOnly = list.filter((t) => t.mdOnly);
    expect(mdOnly.length).toBeGreaterThan(0);
    expect(mdOnly.every((t) => t.tierNote === "For MD applicants")).toBe(true);
    const firstMd = list.findIndex((t) => t.mdOnly);
    expect(list.slice(firstMd).every((t) => t.mdOnly)).toBe(true);
    expect(list).toHaveLength(TOOLS.length);
  });
});
