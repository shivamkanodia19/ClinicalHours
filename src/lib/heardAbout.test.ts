import { describe, expect, it } from "vitest";
import { decodeHeard, encodeHeard, groupHeard, HEARD_CHIPS } from "./heardAbout";

describe("encodeHeard", () => {
  it("stores a bare key when the option has no detail", () => {
    expect(encodeHeard({ key: "google_search", detail: "ignored" })).toBe("google_search");
  });
  it("adds a trimmed detail for Other and the Which one follow-ups", () => {
    expect(encodeHeard({ key: "ai_assistant", detail: "  ChatGPT " })).toBe("ai_assistant: ChatGPT");
    expect(encodeHeard({ key: "other", detail: "my roommate's group chat" })).toBe("other: my roommate's group chat");
    expect(encodeHeard({ key: "social_media", detail: "" })).toBe("social_media");
  });
  it("caps details at the option limit", () => {
    expect(encodeHeard({ key: "other", detail: "x".repeat(300) })).toBe(`other: ${"x".repeat(120)}`);
    expect(encodeHeard({ key: "social_media", detail: "y".repeat(100) })).toBe(`social_media: ${"y".repeat(60)}`);
  });
  it("returns null for nothing picked", () => {
    expect(encodeHeard({ key: "", detail: "x" })).toBeNull();
  });
});

describe("decodeHeard", () => {
  it("round-trips", () => {
    for (const v of [
      { key: "ai_assistant", detail: "Claude" },
      { key: "other", detail: "a: b" },
      { key: "friend_classmate", detail: "" },
    ] as const) expect(decodeHeard(encodeHeard(v))).toEqual(v);
  });
  it("treats old free text as other", () => {
    expect(decodeHeard("TikTok")).toEqual({ key: "other", detail: "TikTok" });
    expect(decodeHeard("google_search is what I used")).toEqual({ key: "other", detail: "google_search is what I used" });
  });
  it("handles empty", () => {
    expect(decodeHeard(null)).toEqual({ key: "", detail: "" });
    expect(decodeHeard("  ")).toEqual({ key: "", detail: "" });
  });
});

describe("groupHeard", () => {
  it("counts per category and lists details", () => {
    const g = groupHeard([
      { heard_about: "ai_assistant: ChatGPT" },
      { heard_about: "ai_assistant: chatgpt" },
      { heard_about: "ai_assistant: Claude" },
      { heard_about: "google_search" },
      { heard_about: "my advisor told me" },
      { heard_about: "other: a group chat" },
    ]);
    expect(g.map((x) => [x.key, x.count])).toEqual([
      ["ai_assistant", 3],
      ["other", 2],
      ["google_search", 1],
    ]);
    expect(g[0].details).toEqual([
      { text: "ChatGPT", count: 2 },
      { text: "Claude", count: 1 },
    ]);
    expect(g[1].details.map((d) => d.text).sort()).toEqual(["a group chat", "my advisor told me"]);
  });
});

describe("HEARD_CHIPS", () => {
  it("store values the admin view reads: a known key, with the AI name as detail", () => {
    const stored = HEARD_CHIPS.map((c) => encodeHeard(c.value));
    expect(stored).toEqual([
      "ai_assistant: ChatGPT", "ai_assistant: Claude", "ai_assistant", "google_search",
      "friend_classmate", "advisor_professor", "social_media", "other",
    ]);
    const groups = groupHeard(stored.map((heard_about) => ({ heard_about: heard_about as string })));
    expect(groups.find((g) => g.key === "ai_assistant")?.count).toBe(3);
    expect(groups.find((g) => g.key === "ai_assistant")?.label).toBe("AI assistant");
  });
});
