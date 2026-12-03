import { describe, expect, it } from "vitest";
import { bodyLimit, overLimitBy } from "../types";

describe("journal body limits", () => {
  it("uses 700 normally and 1,325 for Most Meaningful", () => {
    expect(bodyLimit(false)).toBe(700);
    expect(bodyLimit(true)).toBe(1325);
  });
  it("reports how far over the limit a body is, counting trimmed text", () => {
    expect(overLimitBy("x".repeat(700), false)).toBe(0);
    expect(overLimitBy("x".repeat(813), false)).toBe(113);
    expect(overLimitBy(`  ${"x".repeat(700)}  `, false)).toBe(0);
    expect(overLimitBy("x".repeat(813), true)).toBe(0);
    expect(overLimitBy("x".repeat(1400), true)).toBe(75);
  });
});
