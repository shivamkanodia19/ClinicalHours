import { describe, expect, it } from "vitest";
import { primaryFee } from "./applicationFees";
import { APPLICATION_COSTS } from "./premium";

describe("primaryFee", () => {
  it("is 0 with no programs", () => {
    expect(primaryFee(185, 65, 0)).toBe(0);
    expect(primaryFee(185, 65, -2)).toBe(0);
  });
  it("charges the first program once, then the additional rate", () => {
    expect(primaryFee(185, 65, 1)).toBe(185);
    expect(primaryFee(185, 65, 10)).toBe(185 + 9 * 65);
  });
  it("uses the published CASPA and AADSAS fees", () => {
    expect(primaryFee(APPLICATION_COSTS.caspa_first, APPLICATION_COSTS.caspa_additional, 3)).toBe(315);
    expect(primaryFee(APPLICATION_COSTS.aadsas_first, APPLICATION_COSTS.aadsas_additional, 2)).toBe(379);
  });
});
