import { describe, expect, it } from "vitest";
import { APPLICATION_COSTS } from "@/lib/premium";
import { defaultCostInputs, estimateCosts, hasMedProgram } from "./costEstimate";

const C = APPLICATION_COSTS;

describe("cost calculator defaults and totals by path", () => {
  it("pre-med and no path keep the MD default: 20 schools plus MCAT, CASPer, PREview and MSAR", () => {
    expect(defaultCostInputs(null)).toEqual(defaultCostInputs("pre_med"));
    const r = estimateCosts(defaultCostInputs("pre_med"));
    expect(r.amcas).toBe(C.amcas_first + 19 * C.amcas_additional);
    expect(r.mcat).toBe(C.mcat);
    expect(r.preview).toBe(C.preview);
    expect(r.msarCost).toBe(C.msar);
    expect(r.total).toBe(
      C.amcas_first + 19 * C.amcas_additional + 20 * C.secondary_avg + C.mcat + C.casper_base + 3 * C.casper_additional + C.preview + C.msar + 8 * 500 + 2 * 15,
    );
  });

  it("pre-PA starts on CASPA programs with no MD-only fees", () => {
    const i = defaultCostInputs("pre_pa");
    expect(i.pa).toBe(10);
    expect(i.md).toBe(0);
    const r = estimateCosts(i);
    expect(r.caspa).toBe(C.caspa_first + 9 * C.caspa_additional);
    expect(r.mcat + r.preview + r.msarCost + r.secondaries + r.amcas).toBe(0);
    expect(r.total).toBe(C.caspa_first + 9 * C.caspa_additional + 3 * 500 + 2 * 15);
  });

  it("pre-dental starts on AADSAS programs with no MD-only fees and no invented DAT fee", () => {
    const r = estimateCosts(defaultCostInputs("pre_dental"));
    expect(r.aadsas).toBe(C.aadsas_first + 9 * C.aadsas_additional);
    expect(r.mcat + r.preview + r.msarCost).toBe(0);
    expect(r.total).toBe(r.aadsas + 3 * 500 + 2 * 15);
  });

  it("high school and nursing start with no programs", () => {
    expect(estimateCosts(defaultCostInputs("high_school")).total).toBe(0);
    expect(estimateCosts(defaultCostInputs("pre_nursing")).total).toBe(2 * 15);
  });

  it("a system with zero programs adds no MD-only fixed fees, even with the toggles on", () => {
    const r = estimateCosts({ ...defaultCostInputs("pre_med"), md: 0 });
    expect(hasMedProgram({ md: 0, do: 0, tx: 0 })).toBe(false);
    expect(r.mcat + r.preview + r.msarCost + r.secondaries).toBe(0);
  });

  it("adding MD schools to a PA plan brings the MD fees in", () => {
    const r = estimateCosts({ ...defaultCostInputs("pre_pa"), md: 2, mcat: true, msar: true });
    expect(r.amcas).toBe(C.amcas_first + C.amcas_additional);
    expect(r.preview).toBe(C.preview);
    expect(r.mcat).toBe(C.mcat);
    expect(r.msarCost).toBe(C.msar);
  });

  it("Fee Assistance only counts the MCAT when it is actually in the total", () => {
    const on = estimateCosts({ ...defaultCostInputs("pre_med"), fap: true });
    expect(on.feeAssistanceSavings).toBe(Math.min(on.amcas, 1068) + C.mcat);
    const pa = estimateCosts({ ...defaultCostInputs("pre_pa"), fap: true });
    expect(pa.feeAssistanceSavings).toBe(0);
  });
});
