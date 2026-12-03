import { describe, expect, it } from "vitest";
import { remainingSources, sourcesExhausted, sourcesFor } from "./mediaSources";

describe("media source fallback", () => {
  const full = sourcesFor("human-1", false);

  it("orders AV1, H.264, 720p for capable clients and 720p only for light ones", () => {
    expect(full.map((s) => s.src)).toEqual([
      "/media/human-1.av1.mp4",
      "/media/human-1.mp4",
      "/media/human-1.720.mp4",
    ]);
    expect(sourcesFor("human-1", true).map((s) => s.src)).toEqual(["/media/human-1.720.mp4"]);
  });

  it("drops failed sources from the front", () => {
    expect(remainingSources(full, 0)).toHaveLength(3);
    expect(remainingSources(full, 1)[0].src).toBe("/media/human-1.mp4");
    expect(remainingSources(full, 2)[0].src).toBe("/media/human-1.720.mp4");
  });

  it("never returns an empty list and clamps odd inputs", () => {
    expect(remainingSources(full, 99)).toHaveLength(1);
    expect(remainingSources(full, -3)).toHaveLength(3);
  });

  it("reports exhaustion only once every source has failed", () => {
    expect(sourcesExhausted(full, 2)).toBe(false);
    expect(sourcesExhausted(full, 3)).toBe(true);
    expect(sourcesExhausted(sourcesFor("human-1", true), 1)).toBe(true);
  });
});
