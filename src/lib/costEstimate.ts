/** Pure math and per-path defaults for the application cost calculator (/costs). No React. */
import { APPLICATION_COSTS } from "@/lib/premium";
import { primaryFee } from "@/lib/applicationFees";
import type { Path } from "@/lib/path";

export const TRANSCRIPT_FEE = 15;
export const FAP_AMCAS_CAP = 1068;

export interface CostInputs {
  md: number;
  do: number;
  tx: number;
  pa: number;
  dental: number;
  secondaryAvg: number;
  interviews: number;
  interviewCost: number;
  mcat: boolean;
  casper: boolean;
  casperPrograms: number;
  msar: boolean;
  transcripts: number;
  fap: boolean;
}

const BASE: CostInputs = {
  md: 0,
  do: 0,
  tx: 0,
  pa: 0,
  dental: 0,
  secondaryAvg: APPLICATION_COSTS.secondary_avg,
  interviews: 0,
  interviewCost: 500,
  mcat: false,
  casper: false,
  casperPrograms: 10,
  msar: false,
  transcripts: 2,
  fap: false,
};

/** Starting inputs for the signed-in student's path. No path (guests) and pre-med keep the long-standing MD defaults. */
export function defaultCostInputs(path: Path | null | undefined): CostInputs {
  switch (path) {
    case "pre_pa":
      return { ...BASE, pa: 10, interviews: 3 };
    case "pre_dental":
      return { ...BASE, dental: 10, interviews: 3 };
    case "pre_nursing":
    case "high_school":
      // No fees for these in the calculator yet: start at zero programs rather than someone else's.
      return { ...BASE, interviews: 0, transcripts: path === "high_school" ? 0 : 2 };
    default:
      return { ...BASE, md: 20, interviews: 8, mcat: true, casper: true, msar: true };
  }
}

/** True when the student is applying through an MD, DO or Texas service, which is what MCAT, MSAR and PREview belong to. */
export function hasMedProgram(i: Pick<CostInputs, "md" | "do" | "tx">): boolean {
  return i.md + i.do + i.tx > 0;
}

export interface CostResult {
  amcas: number;
  aacomas: number;
  tmdsas: number;
  caspa: number;
  aadsas: number;
  secondaries: number;
  mcat: number;
  casper: number;
  preview: number;
  msarCost: number;
  interviewTotal: number;
  transcriptTotal: number;
  feeAssistanceSavings: number;
  total: number;
  applying: number;
}

export function estimateCosts(i: CostInputs): CostResult {
  const med = hasMedProgram(i);
  const amcas = primaryFee(APPLICATION_COSTS.amcas_first, APPLICATION_COSTS.amcas_additional, i.md);
  const aacomas = primaryFee(APPLICATION_COSTS.aacomas_first, APPLICATION_COSTS.aacomas_additional, i.do);
  const tmdsas = i.tx > 0 ? APPLICATION_COSTS.tmdsas_flat : 0;
  const caspa = primaryFee(APPLICATION_COSTS.caspa_first, APPLICATION_COSTS.caspa_additional, i.pa);
  const aadsas = primaryFee(APPLICATION_COSTS.aadsas_first, APPLICATION_COSTS.aadsas_additional, i.dental);
  const secondaries = (i.md + i.do) * i.secondaryAvg;
  // MD-only fixed fees: nothing to pay them for without an MD, DO or Texas program.
  const mcat = med && i.mcat ? APPLICATION_COSTS.mcat : 0;
  const msarCost = med && i.msar ? APPLICATION_COSTS.msar : 0;
  const preview = med ? APPLICATION_COSTS.preview : 0;
  const casper = i.casper
    ? APPLICATION_COSTS.casper_base + Math.max(0, i.casperPrograms - APPLICATION_COSTS.casper_free_programs) * APPLICATION_COSTS.casper_additional
    : 0;
  const interviewTotal = i.interviews * i.interviewCost;
  const transcriptTotal = i.transcripts * TRANSCRIPT_FEE;

  let total = amcas + aacomas + tmdsas + caspa + aadsas + secondaries + mcat + casper + preview + msarCost + interviewTotal + transcriptTotal;
  let feeAssistanceSavings = 0;
  if (i.fap) {
    feeAssistanceSavings = Math.min(amcas, FAP_AMCAS_CAP) + mcat;
    total -= feeAssistanceSavings;
  }
  const applying = amcas + aacomas + tmdsas + caspa + aadsas + secondaries;
  return { amcas, aacomas, tmdsas, caspa, aadsas, secondaries, mcat, casper, preview, msarCost, interviewTotal, transcriptTotal, feeAssistanceSavings, total, applying };
}
