import { describe, expect, it } from "vitest";
import {
  buildExport,
  buildStudentCsv,
  buildSummary,
  describeItem,
  formatFieldValue,
  groupProfileFields,
  groupTimeline,
  journalMetadata,
  mergeTimeline,
  slugToName,
  summarizeFeatures,
  type TimelineItem360,
} from "../student360Logic";
import { fromWorkspace } from "../student360";
import type { StudentWorkspace } from "../workspace";

const item = (over: Partial<TimelineItem360>): TimelineItem360 => ({
  id: "a", at: "2026-12-01T15:00:00Z", source: "event", type: "page_view", category: "pages", path: "/x", detail: {}, raw: {}, session: "s1", pre_signup: false, ...over,
});

describe("describeItem", () => {
  it("reads searches in plain words", () => {
    expect(describeItem(item({ type: "opportunity_search", detail: { query: "Chicago", result_count: 24 } })).text).toBe("Searched 'Chicago' · 24 results");
    expect(describeItem(item({ type: "opportunity_search", detail: { query: "x", result_count: 0, zero_results: true } })).text).toContain("no results");
  });
  it("names listings from the slug", () => {
    expect(describeItem(item({ type: "opportunity_viewed", detail: { slug: "rush-university-medical-center" } })).text).toBe("Opened Rush University Medical Center");
    expect(slugToName("")).toBeNull();
  });
  it("describes apply taps and feature events", () => {
    expect(describeItem(item({ type: "outbound_apply_click", detail: { slug: "mercy-hospital", destination_host: "mercy.org" } })).text).toBe("Tapped Apply on Mercy Hospital → mercy.org");
    expect(describeItem(item({ type: "tool_used", detail: { feature: "hours", action: "import_completed" } })).text).toBe("Finished an hours import");
    expect(describeItem(item({ type: "tool_used", detail: { feature: "feedback", action: "dismissed" } })).text).toBe("Dismissed the feedback prompt");
    expect(describeItem(item({ type: "tool_used", detail: { feature: "costs", action: "estimate" } })).text).toBe("Used Costs: estimate");
  });
  it("describes source-table rows and never prints journal text", () => {
    const j = describeItem(item({ source: "db", type: "journal_entry_created", detail: { words: 210, most_meaningful: true, place: "Mercy", body: "SECRET" } }));
    expect(j.text).toContain("210 words");
    expect(j.text).toContain("Most Meaningful");
    expect(j.text).not.toContain("SECRET");
    expect(describeItem(item({ source: "db", type: "hours_entry", detail: { hours: 3, place: "Mercy", care_level: "pce", entry_date: "2026-11-02" } })).text).toBe("Logged 3h at Mercy (PCE) for Nov 2, 2026");
  });
  it("survives odd data", () => {
    expect(describeItem({ type: "mystery_event", path: null, detail: null as never, source: "event" }).text).toBe("Mystery event");
  });
});

describe("mergeTimeline", () => {
  it("dedupes by id and sorts newest first with id tie-break", () => {
    const merged = mergeTimeline([
      [item({ id: "b", at: "2026-12-01T10:00:00Z" }), item({ id: "a", at: "2026-12-01T12:00:00Z" })],
      [item({ id: "a", at: "2026-12-01T12:00:00Z" }), item({ id: "c", at: "2026-12-01T12:00:00Z" })],
    ]);
    expect(merged.map((i) => i.id)).toEqual(["c", "a", "b"]);
  });
});

describe("groupTimeline", () => {
  it("groups by Central day then by session run", () => {
    const items = [
      item({ id: "1", at: "2026-12-02T15:00:00Z", session: "s2" }),
      item({ id: "2", at: "2026-12-02T14:59:00Z", session: "s2" }),
      item({ id: "3", at: "2026-12-02T14:00:00Z", session: null, source: "db" }),
      item({ id: "4", at: "2026-12-01T15:00:00Z", session: "s1", pre_signup: true }),
    ];
    const days = groupTimeline(items, { s2: { first_at: "a", last_at: "b", events: 2, page_views: 2, entry_path: "/", device_type: "mobile", browser: "Safari", os: "iOS", referrer_host: null } });
    expect(days.map((d) => d.day)).toEqual(["2026-12-02", "2026-12-01"]);
    expect(days[0].blocks.map((b) => b.items.length)).toEqual([2, 1]);
    expect(days[0].blocks[0].info?.device_type).toBe("mobile");
    expect(days[1].blocks[0].preSignup).toBe(true);
  });
});

describe("buildSummary", () => {
  it("writes the one-line summary", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    expect(
      buildSummary({ created_at: "2026-11-12T18:00:00Z", providers: ["google"], signup_landing_path: "/opportunities/rush", signup_referrer_host: null, city: "Chicago", saved: 3, hours_total: 12, last_active_at: "2026-11-30T12:00:00Z" }, now),
    ).toBe("Signed up Nov 12, 2026 from a listing page via Google. Saved 3 places in Chicago, logged 12 hours, last seen 2d ago.");
  });
  it("handles an empty student", () => {
    const s = buildSummary({ created_at: "2026-11-12T18:00:00Z", providers: [], signup_landing_path: null, signup_referrer_host: null, city: null, saved: 0, hours_total: 0, last_active_at: null });
    expect(s).toContain("Hasn't saved any places");
    expect(s).toContain("never seen");
  });
});

describe("profile fields", () => {
  it("groups known columns and puts new ones under Other fields, nulls as not set", () => {
    const g = groupProfileFields({ id: "1", full_name: "A", city: null, heard_about: "ai_assistant: ChatGPT", brand_new_column: 5, pre_med_track: "pre_pa" });
    expect(g.find((x) => x.title === "Other fields")?.fields[0]).toMatchObject({ key: "brand_new_column", value: "5" });
    const all = g.flatMap((x) => x.fields);
    expect(all.find((f) => f.key === "city")?.value).toBe("not set");
    expect(all.find((f) => f.key === "heard_about")?.value).toBe("AI assistant: ChatGPT");
    expect(all.find((f) => f.key === "pre_med_track")?.value).toBe("Pre-PA");
  });
  it("formats values", () => {
    expect(formatFieldValue("x", true)).toBe("Yes");
    expect(formatFieldValue("x", [])).toBe("not set");
    expect(formatFieldValue("x", "  ")).toBe("not set");
  });
});

describe("summarizeFeatures", () => {
  it("adds table counts to tracked uses", () => {
    const rows = summarizeFeatures(
      [{ feature: "journal", action: "export", uses: 2, last_at: "2026-12-01T00:00:00Z" }, { feature: "costs", action: "estimate", uses: 1, last_at: null }],
      { journal: 4, saved_with_bell: 2 },
    );
    expect(rows.find((r) => r.label === "Journal")).toMatchObject({ uses: 6, lastAt: "2026-12-01T00:00:00Z" });
    expect(rows.find((r) => r.label === "Alerts bell")?.uses).toBe(2);
    expect(rows.find((r) => r.label === "Cost calculator")?.uses).toBe(1);
  });
});

const profilePayload = {
  header: { id: "u1", full_name: "=EVIL()", email: "a@b.c" },
  profile: { id: "u1", full_name: "=EVIL()", heard_about: "google_search" },
  counts: { saved: 1 },
  saved: [{ name: "+Mercy", status: "saved", created_at: "2026-12-01T00:00:00Z" }],
  hours: [{ entry_date: "2026-11-02", place: "Mercy", hours: 3, activity_type: "scribe", care_level: "pce" }],
  journal: [{ entry_date: "2026-11-03", place: "Mercy", words: 120, most_meaningful: true, body: "PRIVATE REFLECTION", title: "PRIVATE TITLE", tags: ["PRIVATE TAG"] }],
  feedback: [{ created_at: "2026-12-01T00:00:00Z", kind: "wish", page: "/dashboard", body: '@cmd "quoted"' }],
};

describe("export", () => {
  const rec = { profile: profilePayload, usage: null, timeline: [item({ id: "t1", type: "opportunity_search", detail: { query: "x", result_count: 1 } })] };

  it("JSON has the sections and the privacy note", () => {
    const j = buildExport(rec, new Date("2026-12-02T00:00:00Z")) as { note: string; student: { saved: unknown[]; journal: Record<string, unknown>[] }; timeline: { text: string }[] };
    expect(j.note).toContain("Journal text is private");
    expect(j.student.saved).toHaveLength(1);
    expect(j.timeline[0].text).toBe("Searched 'x' · 1 results");
    expect(j.student.journal[0]).toMatchObject({ words: 120, most_meaningful: true });
  });

  it("journal text never appears in the JSON or CSV export", () => {
    const text = JSON.stringify(buildExport(rec)) + buildStudentCsv(rec);
    expect(text).not.toContain("PRIVATE");
    expect(journalMetadata(profilePayload.journal)[0]).not.toHaveProperty("body");
  });

  it("CSV neutralizes formula cells and escapes quotes", () => {
    const csv = buildStudentCsv(rec);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("section,date,item,detail,value");
    expect(csv).toContain("'=EVIL()");
    expect(csv).toContain("'+Mercy");
    expect(csv).toContain("'@cmd \"\"quoted\"\"");
    expect(csv).toContain("journal (metadata only)");
  });
});

describe("fallback from the older workspace RPC", () => {
  it("turns journal text into a word count and drops it", () => {
    const ws = {
      profile: { id: "u1", full_name: "A", email: "a@b.c", auth_provider: "google", created_at: "2026-11-01T00:00:00Z" },
      saved: [], tracker_items: [], experience_entries: [],
      journal_entries: [{ id: "j", entry_date: "2026-11-02", title: "T", body: "one two three", tags: ["x"], is_most_meaningful: false, experience_label: null, hours: null, source: "web", opportunity_name: "Mercy", created_at: "2026-11-02T00:00:00Z" }],
    } as unknown as StudentWorkspace;
    const p = fromWorkspace(ws, [])!;
    expect(p.journal[0]).toMatchObject({ words: 3, place: "Mercy" });
    expect(JSON.stringify(p)).not.toContain("one two three");
    expect(p.header.providers).toEqual(["google"]);
  });
});
