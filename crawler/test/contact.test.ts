import { describe, expect, it } from "vitest";
import { extractVolunteerEmail, registrableDomain, type MailtoLink } from "../src/classify/contact.ts";
import { extract } from "../src/extract.ts";
import { classify } from "../src/classify/index.ts";

const HOST = "www.stlukeshospital.org";
const pick = (text: string, mailtos: MailtoLink[] = [], host = HOST) => extractVolunteerEmail(text, mailtos, host);
const mt = (email: string, text = email, context = ""): MailtoLink => ({ email, text, context });

describe("extractVolunteerEmail: accepts", () => {
  it("a volunteer mailbox in plain text", () => {
    expect(pick("Questions? Email our Volunteer Services office at volunteer@stlukeshospital.org or call 555-0100."))
      .toEqual({ email: "volunteer@stlukeshospital.org", source: "text" });
  });

  it("keeps the coordinator's own work address when the page names it as the volunteer contact", () => {
    const r = pick("", [mt("jane.doe@stlukeshospital.org", "Jane Doe", "Volunteer Coordinator: Jane Doe, contact her to start the process")]);
    expect(r).toEqual({ email: "jane.doe@stlukeshospital.org", source: "mailto" });
    expect(pick("Volunteer questions? Email jsmith@stlukeshospital.org")?.email).toBe("jsmith@stlukeshospital.org");
  });

  it("does not keep a person's address with no volunteer words around it, or on a free mail domain", () => {
    expect(pick("Media inquiries: jane.doe@stlukeshospital.org")).toBeNull();
    expect(pick("Volunteer coordinator: janedoe1987@gmail.com")).toBeNull();
  });

  it("prefers the volunteer mailbox over a coordinator's own address", () => {
    expect(pick("Volunteer Coordinator Jane Doe, jane.doe@stlukeshospital.org. Or write to volunteers@stlukeshospital.org.")?.email).toBe("volunteers@stlukeshospital.org");
  });

  it("prefers the volunteer mailbox over a generic one on the same page", () => {
    const r = pick("Hospital info: info@stlukeshospital.org. Volunteer questions: volunteers@stlukeshospital.org.");
    expect(r?.email).toBe("volunteers@stlukeshospital.org");
  });

  it("reports mailto when the same address is also a link", () => {
    const r = pick("Write to auxiliary@stlukeshospital.org.", [mt("Auxiliary@StLukesHospital.org")]);
    expect(r).toEqual({ email: "auxiliary@stlukeshospital.org", source: "mailto" });
  });

  it("reads simple obfuscation", () => {
    expect(pick("Volunteer inquiries: volunteers [at] stlukeshospital [dot] org")?.email).toBe("volunteers@stlukeshospital.org");
    expect(pick("Contact the student volunteer office: students(at)stlukeshospital(dot)org")?.email).toBe("students@stlukeshospital.org");
  });

  it("allows a sister domain of the same organisation and the same registrable domain on a subdomain", () => {
    expect(pick("Volunteer office: volunteer@stlu.org", [], "www.stlukeshospital.org")).toBeNull();                // shared prefix too short: rejected
    expect(pick("Volunteer office: volunteer@stlukeshealth.org", [], "www.stlukes.org")?.email).toBe("volunteer@stlukeshealth.org");
    expect(pick("Volunteer office: volunteer@mail.stlukeshospital.org")?.email).toBe("volunteer@mail.stlukeshospital.org");
  });

  it("accepts a volunteer platform mailbox only when it is clearly the volunteer office", () => {
    expect(pick("Contact volunteer@volgistics.com", [], "www.stlukeshospital.org")?.email).toBe("volunteer@volgistics.com");
    expect(pick("Volunteer support: help@volgistics.com", [], "www.stlukeshospital.org")).toBeNull();
  });

  it("takes a job-style address when its local part is volunteer related", () => {
    expect(pick("Email hr.volunteer@stlukeshospital.org about volunteering")?.email).toBe("hr.volunteer@stlukeshospital.org");
  });
});

describe("extractVolunteerEmail: rejects", () => {
  it.each([
    ["noreply", "Volunteer applications: noreply@stlukeshospital.org"],
    ["no-reply", "Volunteer applications: no-reply@stlukeshospital.org"],
    ["webmaster", "Volunteer page problems? webmaster@stlukeshospital.org"],
    ["privacy", "Volunteer privacy questions: privacy@stlukeshospital.org"],
    ["careers", "Volunteers who want paid work: careers@stlukeshospital.org"],
    ["hr", "Volunteer and staff paperwork: hr@stlukeshospital.org"],
    ["jobs", "jobs@stlukeshospital.org for open volunteer-adjacent roles"],
    ["recruiting", "Recruiting: recruiting@stlukeshospital.org (volunteers see below)"],
    ["billing", "Volunteers, billing questions: billing@stlukeshospital.org"],
    ["media", "Volunteer stories for the press: media@stlukeshospital.org"],
    ["press", "Volunteer news: press@stlukeshospital.org"],
  ])("%s", (_name, text) => {
    expect(pick(text)).toBeNull();
  });

  it("asset names and bad TLDs", () => {
    expect(pick("Volunteer banner logo@2x.png and icon@stlukeshospital.svg and volunteer@stlukeshospital.png")).toBeNull();
    expect(pick("Volunteer sprite volunteer@2x.jpg")).toBeNull();
  });

  it("an unrelated domain or free mail", () => {
    expect(pick("Volunteer coordinator: volunteer@otherhospital.org")).toBeNull();
    expect(pick("Volunteer coordinator: stlukesvolunteers@gmail.com")).toBeNull();
    expect(pick("", [mt("volunteer@otherhospital.org", "Volunteer office")])).toBeNull();
  });

  it("an address with no tie to volunteering", () => {
    expect(pick("Patient billing questions: patients@stlukeshospital.org. Parking: parking@stlukeshospital.org")).toBeNull();
    expect(pick("Careers at St. Luke's. Email recruiter@stlukeshospital.org")).toBeNull();
  });

  it("plain English 'at' is not obfuscation", () => {
    expect(pick("Volunteers meet at stlukeshospital dot org events")).toBeNull();
  });

  it("nothing at all", () => {
    expect(pick("Volunteer today! Apply online.")).toBeNull();
  });
});

describe("registrableDomain", () => {
  it("handles plain and two-part endings", () => {
    expect(registrableDomain("www.mayo.edu")).toBe("mayo.edu");
    expect(registrableDomain("volunteer.health.stluke.org")).toBe("stluke.org");
    expect(registrableDomain("www.nhs-trust.co.uk")).toBe("nhs-trust.co.uk");
  });
});

describe("page to result", () => {
  const html = `<html><body><nav><a href="mailto:webmaster@stlukeshospital.org">Site help</a></nav><main>
    <h1>Volunteer Services</h1>
    <p>We are accepting volunteer applications on a rolling basis.</p>
    <p>Questions? <a href="mailto:volunteers@stlukeshospital.org?subject=Volunteering">Email the Volunteer Office</a></p>
  </main><footer>Contact <a href="mailto:info@stlukeshospital.org">info</a></footer></body></html>`;

  it("extract keeps main-content mailtos only; classify stores the best one", () => {
    const ex = extract(html, "https://www.stlukeshospital.org/volunteer");
    expect(ex.mailtos.map((m) => m.email)).toEqual(["volunteers@stlukeshospital.org"]);
    const res = classify(ex.text, "https://www.stlukeshospital.org/volunteer", ex.mainLinks, "2026-12-21", ex.title, ex.mailtos);
    expect(res.volunteer_email).toBe("volunteers@stlukeshospital.org");
    expect(res.volunteer_email_source).toBe("mailto");
  });

  it("no address on the page gives nulls", () => {
    const ex = extract("<html><body><main><p>Volunteer with us.</p></main></body></html>", "https://www.stlukeshospital.org/v");
    const res = classify(ex.text, "https://www.stlukeshospital.org/v", ex.mainLinks, "2026-12-21", ex.title, ex.mailtos);
    expect(res.volunteer_email).toBeNull();
    expect(res.volunteer_email_source).toBeNull();
  });
});

describe("apply link platforms", () => {
  const apply = (href: string, text: string) =>
    classify("Volunteer with us.", "https://www.stlukeshospital.org/volunteer", [{ href, text }], "2026-12-21").apply_url;

  it.each([
    ["https://www.givepulse.com/group/12345-St-Lukes", "Join us"],
    ["https://stlukes.volunteerlocal.com/volunteer", "Volunteer"],
    ["https://ssl.volgistics.com/ap/1234", "Apply"],
    ["https://stlukes.volunteerhub.com/vv2/", "Register"],
    ["https://volunteer.betterimpact.com/Application/123", "Apply"],
    ["https://stlukes.galaxydigital.com/need/", "Opportunities"],
  ])("recognizes %s", (href, text) => {
    expect(apply(href, text)).toBe(href);
  });

  it("recognizes more apply wordings on the hospital's own links", () => {
    expect(apply("https://www.stlukeshospital.org/volunteer/form", "Become a volunteer")).toBe("https://www.stlukeshospital.org/volunteer/form");
    expect(apply("https://www.stlukeshospital.org/volunteer/form", "Submit your application")).toBe("https://www.stlukeshospital.org/volunteer/form");
    expect(apply("https://www.stlukeshospital.org/about", "About us")).toBeNull();
  });
});
