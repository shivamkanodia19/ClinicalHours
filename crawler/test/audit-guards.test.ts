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

describe("volunteer platform links (program-listed follow-up, 2026-12-24)", () => {
  const apply = (href: string, text = "Apply now") => [{ href, text }];

  it("a link to volunteer-only software counts on a /careers or /join-our-team page too", () => {
    for (const url of ["https://x.org/careers/volunteer", "https://x.org/join-our-team/volunteer/volunteer-application"]) {
      const r = classify("Join our volunteer team and support patients.", url, apply("https://www.volgistics.com/appform/123456"), NOW, "");
      expect(r.status).toBe("rolling");
      expect(r.confidence).toBe("medium");
      expect(r.evidence).toContain("volgistics");
    }
    const vsys = classify("Join our team.", "https://x.org/careers/volunteer", apply("https://umiami.vsyslive.com/pages/app/VOLAPP"), NOW, "");
    expect(vsys.status).toBe("rolling");
    expect(vsys.platform).toBe("vsys");
  });

  it("a career-page quote with no volunteer words is still dropped when the platform link is a generic form", () => {
    const r = classify("Nursing students. Open application period: September 1 to October 30, 2026 for pre-residency nurses.", "https://www.balladhealth.org/careers/nursing/student-opportunities",
      apply("https://forms.office.com/Pages/ResponsePage.aspx?id=abc", "Student internship form"), NOW, "");
    expect(r.status).toBe("unknown");
  });

  it("an open phrase with no volunteer words on a careers URL is still dropped, even if the URL path names volunteering", () => {
    const r = classify("We are currently accepting applications for our program.", "https://x.org/careers/volunteer/apply", [], NOW, "");
    expect(r.status).toBe("unknown");
  });

  it("a Login link is skipped, and an apply link on the same page is used; Login alone stays unknown", () => {
    const both = classify("Volunteer with us.", "https://x.org/volunteer",
      [{ href: "https://www.volgistics.com/vicnet/1/login", text: "Login" }, { href: "https://www.volgistics.com/appform/99", text: "Volunteer application" }], NOW, "");
    expect(both.status).toBe("rolling");
    expect(both.apply_url).toBe("https://www.volgistics.com/appform/99");
    const loginOnly = classify("Volunteer with us.", "https://x.org/volunteer", [{ href: "https://www.volgistics.com/vicnet/1/login", text: "Login" }], NOW, "");
    expect(loginOnly.status).toBe("unknown");
    expect(loginOnly.reasons).toContain("platform_link_login_only:volgistics");
  });

  it("Jotform and Formstack forms count only when the link reads like volunteering", () => {
    expect(classify("Volunteer with us.", "https://x.org/volunteer", apply("https://redeemerhealthsystem.formstack.com/forms/hospice_volunteer_application", "Volunteer application"), NOW, "").status).toBe("rolling");
    expect(classify("Volunteer with us.", "https://x.org/volunteer", apply("https://form.jotform.com/252095750045051", "Volunteer form"), NOW, "").platform).toBe("jotform");
    expect(classify("Volunteer with us.", "https://x.org/volunteer", apply("https://form.jotform.com/252095750045051", "Contact us"), NOW, "").status).toBe("unknown");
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
