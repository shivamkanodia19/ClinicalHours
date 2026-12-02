import { describe, expect, it } from "vitest";
import { contactMailto } from "./contactMailto";
import { SUPPORT_EMAIL } from "./site";

describe("contactMailto", () => {
  it("goes to the working inbox with the draft prefilled", () => {
    const url = contactMailto({ name: "Sam", email: "sam@uni.edu", subject: "Wrong phone", message: "The number on the page is out of date & wrong." });
    expect(url.startsWith(`mailto:${SUPPORT_EMAIL}?`)).toBe(true);
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("subject")).toBe("Wrong phone");
    expect(q.get("body")).toContain("out of date & wrong.");
    expect(q.get("body")).toContain("From: Sam · sam@uni.edu");
  });
  it("falls back to a subject and caps very long messages", () => {
    const url = contactMailto({ name: "", email: "", subject: " ", message: "x".repeat(5000) });
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("subject")).toBe("ClinicalHours contact");
    expect((q.get("body") ?? "").length).toBeLessThanOrEqual(1500);
  });
  it("uses the gmail inbox, not the address with no mailbox", () => {
    expect(SUPPORT_EMAIL).toBe("clinicalhours.org@gmail.com");
  });
});
