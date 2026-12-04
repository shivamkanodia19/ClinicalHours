import { describe, expect, it } from "vitest";
import { parseDirApplication } from "./DirectoryStatus";
import { PROGRAM_LISTED_LINE, isProgramListed, statusLine } from "@/lib/stickiness/logic";

const opp = (application: Record<string, unknown>, links: Record<string, unknown> = {}) => ({ opportunity: { application, links } });

describe("program listed (unknown status, volunteer program page found)", () => {
  it("is read from the directory response", () => {
    const r = parseDirApplication(opp(
      { status: "unknown", program_found: true, apply_url: "https://x.org/volunteer/apply", checked_on: "2026-12-02" },
      { volunteer_page: "https://x.org/volunteer" },
    ));
    expect(r).toMatchObject({ status: "unknown", program_found: true, program_page_url: "https://x.org/volunteer", apply_url: "https://x.org/volunteer/apply" });
    expect(isProgramListed(r)).toBe(true);
  });

  it("needs status unknown, and a page link must be http(s)", () => {
    expect(parseDirApplication(opp({ status: "rolling", program_found: true }, { volunteer_page: "https://x.org/v" }))?.program_found).toBe(false);
    expect(parseDirApplication(opp({ status: "unknown", program_found: true }, { volunteer_page: "javascript:alert(1)" }))?.program_page_url).toBeNull();
    expect(parseDirApplication(opp({ status: "unknown" }))?.program_found).toBe(false);
    // an older backend that does not send the field behaves as before
    expect(isProgramListed(parseDirApplication({ opportunity: { application: { status: "unknown" } } }))).toBe(false);
  });

  it("has its own plain line with the date we read their page", () => {
    const a = parseDirApplication(opp({ status: "unknown", program_found: true, checked_on: "2026-12-02" }, { volunteer_page: "https://x.org/v" }));
    expect(statusLine(a)).toBe(`${PROGRAM_LISTED_LINE} Checked Dec 2.`);
    expect(PROGRAM_LISTED_LINE).not.toMatch(/—/);
    // a place with no crawled page keeps the old wording
    expect(statusLine(parseDirApplication(opp({ status: "unknown", checked_on: "2026-12-02" })))).toBe("Not confirmed yet.");
  });
});
