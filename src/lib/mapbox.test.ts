import { describe, expect, it } from "vitest";
import { validMapboxToken } from "./mapbox";

describe("validMapboxToken", () => {
  it("accepts pk.<payload>.<signature>", () => {
    expect(validMapboxToken("pk.abc.def")).toBe("pk.abc.def");
  });
  it("treats truncated, empty or missing tokens as unavailable", () => {
    expect(validMapboxToken("pk.abc")).toBe("");
    expect(validMapboxToken("")).toBe("");
    expect(validMapboxToken(undefined)).toBe("");
  });
});
