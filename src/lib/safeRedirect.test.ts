import { describe, expect, it } from "vitest";
import { safeInternalPath } from "./safeRedirect";

describe("safeInternalPath", () => {
  it.each(["/dashboard", "/opportunities?state=TX", "/a/b#c", "/"])("accepts %s", (v) => {
    expect(safeInternalPath(v)).toBe(v);
  });
  it.each(["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/\t/evil.com", "", null, undefined, "evil.com", "/\n/evil.com"])(
    "rejects %j",
    (v) => {
      expect(safeInternalPath(v as string | null | undefined)).toBeNull();
    },
  );
});
