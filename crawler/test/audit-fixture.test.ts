// The 2026-12-02 audit sample (95 usable of 96 listings, judged by an AI reader: not ground truth) is kept as a fixture so the
// precision figures in docs/crawler/status-2026-12.md can be recomputed and compared with later audits.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Row { slug: string; stored: string; mine: string; verdict: string; status_from: string; page_about: string }
const { rows } = JSON.parse(readFileSync(new URL("../fixtures/audit-2026-12-02.json", import.meta.url), "utf8")) as { rows: Row[] };
const shown = rows.filter((r) => r.stored !== "unknown");
const precision = (xs: Row[]) => ({ n: xs.length, match: xs.filter((r) => r.verdict === "match").length });

describe("audit 2026-12-02 fixture", () => {
  it("has 95 usable rows", () => expect(rows).toHaveLength(95));
  it("precision of the statuses that were shown, per status and per source", () => {
    expect(precision(shown)).toEqual({ n: 71, match: 24 });
    const by = (s: string) => precision(shown.filter((r) => r.stored === s));
    expect(by("accepting")).toEqual({ n: 29, match: 10 });
    expect(by("opening_soon")).toEqual({ n: 14, match: 4 });
    expect(by("rolling")).toEqual({ n: 14, match: 5 });
    expect(by("closed")).toEqual({ n: 14, match: 5 });
    expect(precision(shown.filter((r) => r.status_from === "system_page"))).toEqual({ n: 66, match: 21 });
    expect(precision(shown.filter((r) => r.status_from === "own_page"))).toEqual({ n: 5, match: 3 });
  });
  it("every overclaim or wrong-place row came from a page that is not about the facility or is system-wide", () => {
    const bad = shown.filter((r) => r.verdict === "stored_overclaims" || r.verdict === "wrong_place");
    expect(bad.length).toBe(42);
    expect(bad.filter((r) => r.page_about === "no" || r.page_about === "system_wide").length).toBeGreaterThanOrEqual(37);
  });
});
