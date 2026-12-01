import { describe, expect, it } from "vitest";
import { toCsv, toMarkdown } from "../export";
import { detectCsvMapping, parseCsvRows, parseCsvText, splitDocument } from "../parse";
import type { ExportableEntry } from "../types";

const ref = new Date("2026-12-01T12:00:00Z");

const entries: ExportableEntry[] = [
  {
    entry_date: "2025-03-14",
    title: "ER shadowing",
    body: "- Watched a code\n- Talked with the charge nurse",
    experience_label: "Mercy Hospital",
    hours: 4.5,
    tags: ["empathy", "teamwork"],
    is_most_meaningful: true,
  },
  {
    entry_date: "2025-04-02",
    title: null,
    body: "=SUM is not a formula here. Plain reflection.",
    experience_label: null,
    hours: null,
    tags: [],
    is_most_meaningful: false,
  },
];

const expected = [
  {
    entry_date: "2025-03-14",
    title: "ER shadowing",
    body: "- Watched a code\n- Talked with the charge nurse",
    experience_label: "Mercy Hospital",
    hours: 4.5,
    tags: ["empathy", "teamwork"],
    is_most_meaningful: true,
  },
  {
    entry_date: "2025-04-02",
    title: "",
    body: "=SUM is not a formula here. Plain reflection.",
    experience_label: null,
    hours: null,
    tags: [],
  },
];

describe("journal export -> import round-trip", () => {
  it("CSV keeps every field, including Most Meaningful and formula-looking text", () => {
    const { headers, rows } = parseCsvText(toCsv(entries));
    expect(parseCsvRows(rows, detectCsvMapping(headers), { ref })).toEqual(expected);
  });

  it("Markdown keeps every field and drops the document title", () => {
    expect(splitDocument(toMarkdown(entries), { ref })).toEqual(expected);
  });

  it("a user's own italic line is left in the body", () => {
    const md = "## 2025-03-14 - Visit\n*felt nervous at first*\n\nThen it went fine.";
    expect(splitDocument(md, { ref })[0].body).toBe("*felt nervous at first*\n\nThen it went fine.");
  });
});
