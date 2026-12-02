import { describe, expect, it } from "vitest";
import { classify } from "../src/classify/index.ts";
import { quoteIsPast } from "../src/classify/guards.ts";

const NOW = "2026-12-02";
const run = (text: string, url: string) => classify(text, url, [], NOW, "");

// Short paraphrases of the quotes in the 2026-12-02 audit; no stored page content.
describe("classifier guards from the audit", () => {
  it("a window that named a month already past is not an open signal (Hillsboro, June 2026 cycle)", () => {
    const r = run("Volunteer program. We are currently accepting volunteer applications for our June 2026 review and interview cycle.", "https://tuality.org/careers/volunteer_opportunities/");
    expect(r.status).toBe("unknown");
    expect(r.evidence).toBeNull();
  });

  it("a career or internship window on a careers page is not a volunteer opening (Altru, Mount Nittany, Ballad)", () => {
    expect(run("Student opportunities. Applications are open March 1st for high school summer internships.", "https://www.altru.org/careers/student-opportunities").status).toBe("unknown");
    expect(run("Student program. Summer semester applications will be accepted from January 1st through February 15th, 2027.", "https://mountnittany.org/careers/student-opportunities").status).not.toBe("opening_soon");
    expect(run("Nursing students. Open application period: September 1 to October 30, 2026 for pre-residency nurses.", "https://www.balladhealth.org/careers/nursing/student-opportunities").status).toBe("unknown");
  });

  it("a volunteer quote on a careers URL still counts", () => {
    const r = run("We are currently accepting volunteer applications for our hospital volunteer program.", "https://x.org/careers/volunteer");
    expect(r.status).toBe("accepting");
  });

  it("'will be accepted beginning in April 2027' is a promised opening, so the page is not plain 'closed' (Boone Health)", () => {
    const r = run("VolunTeen program. Applications will be accepted beginning in April 2027 until all the positions have been filled.", "https://boone.health/careers/volunteers/volunteen/");
    expect(r.status).toBe("unknown");     // month-only date: not guessed, goes to review rather than showing 'closed'
    expect(r.conflict).toBe(true);
  });

  it("an ordinary current open phrase is unchanged", () => {
    expect(run("Hospital volunteer program. We are currently accepting volunteer applications.", "https://x.org/volunteer").status).toBe("accepting");
  });
});

describe("apply links", () => {
  it("a job-board link is not offered as the way to apply to volunteer (Huntsville workable, Ballad nurse portal)", () => {
    const links = [{ href: "https://apply.workable.com/huntsville-memorial-hospital/", text: "Apply now" }];
    const r = classify("Careers at our hospital. Apply now for open jobs.", "https://www.huntsvillememorial.com/about/careers/", links, NOW, "");
    expect(r.apply_url).toBeNull();
  });
});

describe("quoteIsPast", () => {
  it("is true only when every month-year has ended and no standing intake is named", () => {
    expect(quoteIsPast("for our June 2026 cycle", NOW)).toBe(true);
    expect(quoteIsPast("for our December 2026 cycle", NOW)).toBe(false);
    expect(quoteIsPast("for the June 2026 cycle and January 2027", NOW)).toBe(false);
    expect(quoteIsPast("year-round, since June 2026", NOW)).toBe(false);
    expect(quoteIsPast("no dates here", NOW)).toBe(false);
  });
});
