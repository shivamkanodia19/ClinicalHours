import { describe, expect, it } from "vitest";
import { parseDirApplication, safeEmail } from "./DirectoryStatus";

const base = { application: { status: "rolling", apply_url: "https://hospital.org/apply" } };

describe("volunteer email from the directory", () => {
  it("is read from the opportunity when it is a plain address", () => {
    const r = parseDirApplication({ opportunity: { ...base, volunteer_email: "volunteers@hospital.org" } });
    expect(r?.volunteer_email).toBe("volunteers@hospital.org");
  });

  it("is null when the backend does not send it yet", () => {
    expect(parseDirApplication({ opportunity: base })?.volunteer_email).toBeNull();
  });

  it("drops anything that is not a plain address", () => {
    expect(safeEmail("a@b.org?subject=x")).toBeNull();
    expect(safeEmail("javascript:alert(1)")).toBeNull();
    expect(safeEmail("x@y@z.org")).toBeNull();
    expect(safeEmail(42)).toBeNull();
    expect(safeEmail("")).toBeNull();
  });
});
