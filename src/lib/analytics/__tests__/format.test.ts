import { describe, expect, it } from "vitest";
import { fmtCompact, fmtInt, fmtPct, pctChange, safeRatio } from "../format";

describe("analytics format helpers", () => {
  it("fmtInt shows a dash for missing values", () => {
    expect(fmtInt(1234.4)).toBe("1,234");
    expect(fmtInt(null)).toBe("—");
    expect(fmtInt(Number.NaN)).toBe("—");
  });

  it("fmtCompact only compacts large numbers", () => {
    expect(fmtCompact(9516)).toBe("9,516");
    expect(fmtCompact(96_000)).toBe("96K");
  });

  it("fmtPct formats ratios", () => {
    expect(fmtPct(0.123)).toBe("12.3%");
    expect(fmtPct(undefined)).toBe("—");
  });

  it("pctChange returns null when there is no baseline", () => {
    expect(pctChange(15, 10)).toBeCloseTo(0.5);
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(null, 3)).toBeNull();
  });

  it("safeRatio guards division by zero", () => {
    expect(safeRatio(1, 4)).toBe(0.25);
    expect(safeRatio(1, 0)).toBeNull();
  });
});
