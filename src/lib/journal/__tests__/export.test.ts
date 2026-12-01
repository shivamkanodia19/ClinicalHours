import { describe, expect, it } from "vitest";
import {
  amcasCharCount,
  groupByExperience,
  toAmcasText,
  toCsv,
  toMarkdown,
  toPrintHtml,
  trimToLimit,
} from "../export";
import { parseCsvRows, parseCsvText, detectCsvMapping } from "../parse";
import type { ExportableEntry } from "../types";

const e = (over: Partial<ExportableEntry>): ExportableEntry => ({
  entry_date: "2025-03-14",
  title: null,
  body: "Body",
  experience_label: null,
  hours: null,
  tags: [],
  is_most_meaningful: false,
  ...over,
});

describe("trimToLimit / amcasCharCount", () => {
  it("collapses whitespace and counts", () => {
    expect(amcasCharCount("a  b\n\nc")).toBe(5);
  });
  it("returns text unchanged under the limit", () => {
    expect(trimToLimit("short text", 700)).toBe("short text");
  });
  it("cuts at a sentence end when one is near the limit", () => {
    const text = "A".repeat(60) + ". " + "B".repeat(60);
    const out = trimToLimit(text, 100);
    expect(out.endsWith(".")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(100);
  });
  it("cuts at a word boundary otherwise", () => {
    const out = trimToLimit("word ".repeat(40), 52);
    expect(out.length).toBeLessThanOrEqual(52);
    expect(out.endsWith("word")).toBe(true);
  });
});

describe("toAmcasText", () => {
  it("groups by experience, oldest first, with char counts", () => {
    const text = toAmcasText([
      e({ entry_date: "2025-04-01", experience_label: "Mercy", body: "second" }),
      e({ entry_date: "2025-03-01", experience_label: "mercy", body: "first", title: "Day one" }),
      e({ entry_date: "2025-03-05", experience_label: null, body: "no site" }),
    ]);
    expect(text).toContain("=== mercy ===");
    expect(text).toContain("=== General ===");
    expect(text.indexOf("first")).toBeLessThan(text.indexOf("second"));
    expect(text).toContain("[2025-03-01] Day one (5/700 chars)");
    expect(text).toContain("(6/700 chars)");
  });

  it("trims to 700, or 1325 for Most Meaningful, and says so", () => {
    const long = "word ".repeat(400); // 1999 chars collapsed
    const text = toAmcasText([
      e({ body: long, experience_label: "A" }),
      e({ body: long, experience_label: "B", is_most_meaningful: true }),
    ]);
    expect(text).toMatch(/\/700 chars, trimmed from 1999\)/);
    expect(text).toMatch(/\[Most Meaningful\] \(\d+\/1325 chars, trimmed from 1999\)/);
    const bodies = text.split("\n").filter((l) => l.startsWith("word"));
    expect(bodies[0].length).toBeLessThanOrEqual(700);
    expect(bodies[1].length).toBeLessThanOrEqual(1325);
    expect(bodies[1].length).toBeGreaterThan(700);
  });

  it("returns an empty string for no entries", () => {
    expect(toAmcasText([])).toBe("");
  });
});

describe("groupByExperience", () => {
  it("merges labels case-insensitively", () => {
    const g = groupByExperience([e({ experience_label: "Mercy" }), e({ experience_label: "mercy" })]);
    expect(g).toHaveLength(1);
    expect(g[0].entries).toHaveLength(2);
  });
});

describe("toCsv", () => {
  it("round-trips through the importer", () => {
    const csv = toCsv([
      e({ title: "ER, night", body: 'Said "hi"\nsecond line', experience_label: "Mercy", hours: 3.5, tags: ["Teamwork", "Growth"] }),
    ]);
    const { headers, rows } = parseCsvText(csv);
    const out = parseCsvRows(rows, detectCsvMapping(headers), { defaultDate: "2025-01-01" });
    expect(out).toEqual([
      {
        entry_date: "2025-03-14",
        title: "ER, night",
        body: 'Said "hi"\nsecond line',
        experience_label: "Mercy",
        hours: 3.5,
        tags: ["Teamwork", "Growth"],
      },
    ]);
  });

  it("escapes spreadsheet formulas", () => {
    expect(toCsv([e({ body: "=HYPERLINK(\"x\")" })])).toContain("'=HYPERLINK");
  });
});

describe("toMarkdown / toPrintHtml", () => {
  it("writes a section per entry with metadata", () => {
    const md = toMarkdown([
      e({ title: "Day one", experience_label: "Mercy", hours: 2, tags: ["Growth"], is_most_meaningful: true }),
    ]);
    expect(md).toContain("## 2025-03-14 - Day one");
    expect(md).toContain("*Site: Mercy | Hours: 2 | Tags: Growth | Most Meaningful*");
  });

  it("escapes HTML in the print view", () => {
    const html = toPrintHtml([e({ body: "<script>alert(1)</script>", title: "a & b" })]);
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("a &amp; b");
  });
});
