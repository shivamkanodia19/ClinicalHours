/**
 * Golden-set evaluator for the rule classifier (spec 2.2).
 *
 *   npx tsx crawler/scripts/eval-golden.ts [--split tune|holdout|all] [--errors] [--json]
 *
 * Loads crawler/fixtures/golden/labels.jsonl and the saved pages (gitignored), runs extract() + classify() exactly
 * like run.ts does, and prints a confusion matrix, per-status precision/recall and date/age/apply_url accuracy.
 * The tune/holdout split is a stable hash of the label id (70/30), so tuning never sees the holdout.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { extract } from "../src/extract.ts";
import { classify } from "../src/classify/index.ts";
import type { AppStatus, ClassifyResult } from "../src/types.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const GOLD = path.join(ROOT, "crawler/fixtures/golden");
export const STATUSES: AppStatus[] = ["accepting", "opening_soon", "rolling", "closed", "unknown"];
export const GATED: AppStatus[] = ["accepting", "opening_soon", "closed"];

export interface Label {
  id: string; opportunity_id: string; url: string; fetched_at: string; status: AppStatus;
  opens_on: string | null; closes_on: string | null; min_age: number | null; apply_url: string | null;
  needs_owner_check?: boolean; blocked?: boolean; label_notes?: string; evidence?: string;
}
export type Split = "tune" | "holdout" | "all";

export function splitOf(id: string): "tune" | "holdout" {
  const h = createHash("sha256").update(id).digest().readUInt32BE(0);
  return h % 10 < 7 ? "tune" : "holdout";
}

export function loadLabels(): Label[] {
  return fs.readFileSync(path.join(GOLD, "labels.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

export function pagePath(l: Label): string {
  const base = path.join(GOLD, "pages", l.opportunity_id);
  return l.id.endsWith("s") ? `${base}~student.html.gz` : `${base}.html.gz`;
}

export const fixturesPresent = (): boolean => {
  try { return loadLabels().every((l) => fs.existsSync(pagePath(l))); } catch { return false; }
};

export function runOne(l: Label): ClassifyResult {
  const html = zlib.gunzipSync(fs.readFileSync(pagePath(l))).toString("utf8");
  const ex = extract(html, l.url);
  return classify(ex.text, l.url, ex.mainLinks, l.fetched_at.slice(0, 10), ex.title, ex.mailtos);
}

const normUrl = (u: string | null): string | null => {
  if (!u) return null;
  try { const x = new URL(u); x.hash = ""; return (x.origin + x.pathname.replace(/\/+$/, "") + x.search).toLowerCase(); } catch { return u.toLowerCase(); }
};

export interface Row { label: Label; res: ClassifyResult }
export interface Metrics {
  n: number;
  matrix: Record<string, Record<string, number>>;       // matrix[truth][pred]
  perStatus: Record<string, { tp: number; predicted: number; actual: number; precision: number | null; recall: number | null }>;
  dates: { labelled: number; exact: number; wrong: number; missed: number; spurious: number };
  age: { labelled: number; exact: number; wrong: number; missed: number; spurious: number };
  apply: { labelled: number; exact: number; wrong: number; missed: number; spurious: number };
  accuracy: number;
}

export function evaluate(rows: Row[]): Metrics {
  const matrix: Metrics["matrix"] = {};
  for (const t of STATUSES) { matrix[t] = {}; for (const p of STATUSES) matrix[t][p] = 0; }
  for (const { label, res } of rows) matrix[label.status][res.status]++;
  const perStatus: Metrics["perStatus"] = {};
  for (const s of STATUSES) {
    const tp = matrix[s][s];
    const predicted = STATUSES.reduce((a, t) => a + matrix[t][s], 0);
    const actual = STATUSES.reduce((a, p) => a + matrix[s][p], 0);
    perStatus[s] = { tp, predicted, actual, precision: predicted ? tp / predicted : null, recall: actual ? tp / actual : null };
  }
  const tally = <T>(get: (r: Row) => [T | null, T | null], eq: (a: T, b: T) => boolean) => {
    const o = { labelled: 0, exact: 0, wrong: 0, missed: 0, spurious: 0 };
    for (const r of rows) {
      const [want, got] = get(r);
      if (want != null) { o.labelled++; if (got == null) o.missed++; else if (eq(want, got)) o.exact++; else o.wrong++; }
      else if (got != null) o.spurious++;
    }
    return o;
  };
  // Dates are scored on pairs (opens_on, closes_on) as two independent fields.
  const dateRows: Row[] = rows;
  const dTally = { labelled: 0, exact: 0, wrong: 0, missed: 0, spurious: 0 };
  for (const f of ["opens_on", "closes_on"] as const) {
    const t = tally<string>((r) => [r.label[f], r.res[f]], (a, b) => a === b);
    for (const k of Object.keys(dTally) as (keyof typeof dTally)[]) dTally[k] += t[k];
  }
  void dateRows;
  return {
    n: rows.length, matrix, perStatus, dates: dTally,
    age: tally<number>((r) => [r.label.min_age, r.res.min_age], (a, b) => a === b),
    apply: tally<string>((r) => [normUrl(r.label.apply_url), normUrl(r.res.apply_url)], (a, b) => a === b),
    accuracy: rows.filter((r) => r.label.status === r.res.status).length / (rows.length || 1),
  };
}

export function load(split: Split): Row[] {
  return loadLabels().filter((l) => split === "all" || splitOf(l.id) === split).map((label) => ({ label, res: runOne(label) }));
}

const pct = (x: number | null): string => (x == null ? "  n/a" : (x * 100).toFixed(1).padStart(5) + "%");

export function report(name: string, m: Metrics): string {
  const out: string[] = [];
  out.push(`\n=== ${name} (n=${m.n}, status accuracy ${(m.accuracy * 100).toFixed(1)}%) ===`);
  out.push("confusion matrix (rows = truth, cols = predicted)");
  out.push(["truth\\pred".padEnd(14), ...STATUSES.map((s) => s.padStart(13))].join(""));
  for (const t of STATUSES) out.push([t.padEnd(14), ...STATUSES.map((p) => String(m.matrix[t][p]).padStart(13))].join(""));
  out.push("");
  out.push("status".padEnd(14) + "predicted".padStart(10) + "actual".padStart(8) + "tp".padStart(5) + "precision".padStart(11) + "recall".padStart(9));
  for (const s of STATUSES) {
    const p = m.perStatus[s];
    out.push(s.padEnd(14) + String(p.predicted).padStart(10) + String(p.actual).padStart(8) + String(p.tp).padStart(5) + pct(p.precision).padStart(11) + pct(p.recall).padStart(9));
  }
  const f = (n: string, o: Metrics["dates"]) =>
    `${n.padEnd(10)} labelled ${String(o.labelled).padStart(3)}  exact ${String(o.exact).padStart(3)}  wrong ${String(o.wrong).padStart(3)}  missed ${String(o.missed).padStart(3)}  spurious ${String(o.spurious).padStart(3)}`;
  out.push("", f("dates", m.dates), f("min_age", m.age), f("apply_url", m.apply));
  return out.join("\n");
}

export function errorsOf(rows: Row[]): string {
  return rows.filter((r) => r.label.status !== r.res.status).map(({ label: l, res }) =>
    `${l.id}\ttruth=${l.status}\tpred=${res.status}\t[${res.reasons.join(",")}]\n  ${l.url}\n  label: ${(l.evidence ?? "").slice(0, 110)}\n  pred : ${(res.evidence ?? "").slice(0, 110)}`).join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const which = (args[args.indexOf("--split") + 1] as Split | undefined) ?? "all";
  if (!fixturesPresent()) { console.error("golden pages missing (crawler/fixtures/golden/pages is gitignored); rebuild with build-golden.ts"); process.exit(2); }
  const splits: Split[] = args.includes("--split") ? [which] : ["tune", "holdout", "all"];
  const results: Record<string, Metrics> = {};
  for (const s of splits) {
    const rows = load(s);
    const m = evaluate(rows);
    results[s] = m;
    if (!args.includes("--json")) {
      console.log(report(s, m));
      if (args.includes("--errors") && s !== "all") console.log("\nerrors:\n" + errorsOf(rows));
    }
  }
  if (args.includes("--json")) console.log(JSON.stringify(results, null, 2));
}
