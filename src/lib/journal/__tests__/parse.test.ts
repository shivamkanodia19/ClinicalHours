import { describe, expect, it } from "vitest";
import { parseDateString } from "../dates";
import {
  detectCsvMapping,
  parseCsvRows,
  parseCsvText,
  parseHeaderLine,
  splitByDates,
  splitByHeadings,
  splitDocument,
} from "../parse";

const REF = new Date(2025, 5, 15); // Jun 15, 2025
const opts = { ref: REF, defaultDate: "2025-06-15" };

describe("parseDateString", () => {
  it.each([
    ["3/14/2025", "2025-03-14"],
    ["03/14/25", "2025-03-14"],
    ["March 14, 2025", "2025-03-14"],
    ["Mar 14, 2025", "2025-03-14"],
    ["2025-03-14", "2025-03-14"],
    ["14 March 2025", "2025-03-14"],
    ["Friday, March 14, 2025", "2025-03-14"],
    ["3/14", "2025-03-14"],
    ["Mar 14", "2025-03-14"],
    ["Mar 14th", "2025-03-14"],
    ["14/3/2025", "2025-03-14"],
  ])("parses %s", (input, expected) => {
    expect(parseDateString(input, REF)).toBe(expected);
  });

  it("rolls a far-future missing-year date back one year", () => {
    expect(parseDateString("Dec 20", REF)).toBe("2024-12-20");
  });

  it("rejects non-dates and impossible dates", () => {
    expect(parseDateString("2/30/2025", REF)).toBeNull();
    expect(parseDateString("hello", REF)).toBeNull();
    expect(parseDateString("", REF)).toBeNull();
    expect(parseDateString("13/45", REF)).toBeNull();
  });
});

describe("parseHeaderLine", () => {
  it("reads a title after a separator and strips markdown", () => {
    expect(parseHeaderLine("## 3/14/2025 - Shadowing ER", REF)).toEqual({ date: "2025-03-14", title: "Shadowing ER" });
    expect(parseHeaderLine("**March 14, 2025**", REF)).toEqual({ date: "2025-03-14", title: "" });
    expect(parseHeaderLine("Date: 2025-03-14", REF)).toEqual({ date: "2025-03-14", title: "" });
  });
  it("does not treat prose as a header", () => {
    expect(parseHeaderLine("I started on 3/14/2025 at the clinic", REF)).toBeNull();
  });
});

describe("splitByDates", () => {
  it("returns [] for empty input", () => {
    expect(splitByDates("", opts)).toEqual([]);
    expect(splitByDates("  \n\n ", opts)).toEqual([]);
  });

  it("returns one entry when there are no dates", () => {
    const out = splitByDates("Just a thought about today.\nSecond line.", opts);
    expect(out).toHaveLength(1);
    expect(out[0].entry_date).toBe("2025-06-15");
    expect(out[0].body).toBe("Just a thought about today.\nSecond line.");
  });

  it("splits on numeric, long, ISO and short month headers", () => {
    const text = [
      "3/14/2025",
      "Took vitals.",
      "",
      "March 15, 2025",
      "Held a patient's hand.",
      "2025-03-16",
      "Observed a procedure.",
      "Mar 17",
      "Cleaned rooms.",
    ].join("\n");
    const out = splitByDates(text, opts);
    expect(out.map((e) => e.entry_date)).toEqual(["2025-03-14", "2025-03-15", "2025-03-16", "2025-03-17"]);
    expect(out.map((e) => e.body)).toEqual([
      "Took vitals.",
      "Held a patient's hand.",
      "Observed a procedure.",
      "Cleaned rooms.",
    ]);
  });

  it("keeps text before the first date as its own entry dated today", () => {
    const out = splitByDates("Intro thoughts\n3/14/2025\nBody", opts);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ entry_date: "2025-06-15", body: "Intro thoughts" });
    expect(out[1]).toMatchObject({ entry_date: "2025-03-14", body: "Body" });
  });

  it("uses a title after the date", () => {
    const out = splitByDates("3/14/2025: Night shift\nLong night.", opts);
    expect(out[0]).toMatchObject({ title: "Night shift", body: "Long night." });
  });

  it("handles CRLF line endings", () => {
    const out = splitByDates("3/14/2025\r\nA\r\n3/15/2025\r\nB", opts);
    expect(out.map((e) => e.body)).toEqual(["A", "B"]);
  });

  it("clamps body to the database limit", () => {
    const out = splitByDates("x".repeat(25000), opts);
    expect(out[0].body.length).toBe(20000);
  });
});

describe("splitByHeadings / splitDocument", () => {
  it("splits markdown on headings and uses date headings as dates", () => {
    const md = "# Week one\nBody one\n## 2025-03-14\nBody two";
    const out = splitByHeadings(md, opts);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ title: "Week one", body: "Body one", entry_date: "2025-06-15" });
    expect(out[1]).toMatchObject({ title: "", body: "Body two", entry_date: "2025-03-14" });
  });

  it("splitDocument prefers date headers, then headings, then one entry", () => {
    expect(splitDocument("# A\ntext\n3/14/2025\nmore", opts).map((e) => e.entry_date)).toEqual([
      "2025-06-15",
      "2025-03-14",
    ]);
    expect(splitDocument("# A\ntext\n# B\nmore", opts).map((e) => e.title)).toEqual(["A", "B"]);
    expect(splitDocument("plain text", opts)).toHaveLength(1);
  });

  it("does not split on headings inside code fences", () => {
    const out = splitByHeadings("# A\n```\n# not a heading\n```\nend", opts);
    expect(out).toHaveLength(1);
  });
});

describe("CSV mapping", () => {
  it("detects columns case-insensitively with aliases", () => {
    const m = detectCsvMapping(["Date", "TITLE", "Reflection", "Organization", "Hours", "Tags"]);
    expect(m).toEqual({
      date: "Date",
      title: "TITLE",
      body: "Reflection",
      site: "Organization",
      hours: "Hours",
      tags: "Tags",
    });
  });

  it("maps notes to body and leaves unknown columns null", () => {
    const m = detectCsvMapping(["when", "notes", "foo"]);
    expect(m.date).toBe("when");
    expect(m.body).toBe("notes");
    expect(m.title).toBeNull();
    expect(m.site).toBeNull();
  });

  it("parses CSV text into drafts", () => {
    const csv = [
      "Date,Title,Notes,Site,Hours,Tags",
      '3/14/2025,ER shift,"Took vitals, talked with a nurse.",Mercy Hospital,4.5,"Teamwork; Growth"',
      ",,,,,",
      "bad date,,Only a body,,abc,",
      "3/16/2025,Title only,,,25,",
    ].join("\n");
    const { headers, rows } = parseCsvText(csv);
    expect(headers).toEqual(["Date", "Title", "Notes", "Site", "Hours", "Tags"]);
    const out = parseCsvRows(rows, detectCsvMapping(headers), opts);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({
      entry_date: "2025-03-14",
      title: "ER shift",
      body: "Took vitals, talked with a nurse.",
      experience_label: "Mercy Hospital",
      hours: 4.5,
      tags: ["Teamwork", "Growth"],
    });
    expect(out[1]).toMatchObject({ entry_date: "2025-06-15", body: "Only a body", hours: null });
    expect(out[2].hours).toBeNull(); // 25 > 24 rejected
  });

  it("skips rows with no usable text", () => {
    const out = parseCsvRows([{ Date: "3/1/2025", Notes: "" }], detectCsvMapping(["Date", "Notes"]), opts);
    expect(out).toEqual([]);
  });
});

describe("splitDocument long bodies", () => {
  it("splits an over-limit body into continuation entries without dropping text", async () => {
    const { splitDocument } = await import("../parse");
    const text = Array.from({ length: 5000 }, (_, i) => `word${i}`).join(" ");
    const out = splitDocument(text);
    expect(out.length).toBeGreaterThan(1);
    expect(out[1].title).toContain("(cont.)");
    expect(out.map((d) => d.body).join(" ").replace(/\s+/g, " ")).toBe(text);
  });
});

describe("parseHeaderLine ISO and US headings agree", () => {
  it("accepts the ISO form the prompt asks for and the US form the hint used to show", () => {
    expect(parseHeaderLine("## 2025-03-14", REF)).toEqual({ date: "2025-03-14", title: "" });
    expect(parseHeaderLine("## 3/14/2025", REF)).toEqual({ date: "2025-03-14", title: "" });
    expect(parseHeaderLine("## 2025-03-14 - Short title", REF)).toEqual({ date: "2025-03-14", title: "Short title" });
  });
});
