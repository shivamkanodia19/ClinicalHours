import { describe, expect, it } from "vitest";
import { parseDirApplication } from "@/components/tracker/DirectoryStatus";
import { applyLink, parseRequirements, requirementRows, type ListingApp } from "./logic";

const app = (over: Partial<ListingApp> = {}): ListingApp => ({
  status: "rolling", apply_url: "https://vsys.example/apply", opens_on: null, closes_on: null, checked_on: "2027-01-01", stale: false, ...over,
});

/** The shape mcp_get_opportunity returns (a Houston Methodist style listing). */
const response = {
  opportunity: {
    application: { status: "rolling", program: "general_volunteer", apply_url: "https://vsys.example/apply" },
    requirements: {
      ages: [16, 17],
      hours: "a minimum of 150 hours",
      screening: ["background_check", "drug_screen", "tb_test", "interview", "orientation", "health_screening"],
      checked_on: "2027-01-01",
      source_url: "https://hospital.example/volunteer",
    },
  },
};

describe("requirements on file", () => {
  it("come through the status request the listing already makes", () => {
    const parsed = parseDirApplication(response)!;
    expect(parsed.program).toBe("general_volunteer");
    expect(requirementRows(parsed.requirements)).toEqual([
      { label: "Ages named", value: "16, 17" },
      { label: "Time commitment", value: "A minimum of 150 hours" },
      { label: "Screening mentioned", value: "Background check, drug screen, TB test, interview, orientation, health screening" },
    ]);
  });

  it("are null when there are none, and unknown codes and bad links are dropped", () => {
    expect(parseRequirements(undefined)).toBeNull();
    expect(parseRequirements({ checked_on: "2027-01-01", source_url: "https://x.org" })).toBeNull();
    expect(parseRequirements({ screening: ["constructor", "made_up"] })).toBeNull();
    expect(parseRequirements({ fee: "$25 application fee", source_url: "javascript:alert(1)" })!.source_url).toBeNull();
  });

  it("keeps their quoted phrase free of em dashes", () => {
    expect(parseRequirements({ hours: "at least 50 hours \u2014 one year" })!.hours).toBe("At least 50 hours, one year");
  });
});

describe("applyLink", () => {
  it("is the application page for open places", () => {
    expect(applyLink(app())).toEqual({ url: "https://vsys.example/apply", system: false });
    expect(applyLink(app({ status: "accepting" }))?.system).toBe(false);
  });
  it("is the health-system page when the status speaks for the system", () => {
    expect(applyLink(app({ scope: "system_wide", source_url: "https://system.example/volunteer" }))).toEqual({
      url: "https://system.example/volunteer",
      system: true,
    });
  });
  it("covers a listed program with an unknown status", () => {
    expect(applyLink(app({ status: "unknown", program_found: true }))?.url).toBe("https://vsys.example/apply");
  });
  it("is never offered for closed, not yet open, unconfirmed or missing", () => {
    expect(applyLink(app({ status: "closed" }))).toBeNull();
    expect(applyLink(app({ status: "opening_soon" }))).toBeNull();
    expect(applyLink(app({ status: "unknown" }))).toBeNull();
    expect(applyLink(app({ apply_url: null }))).toBeNull();
    expect(applyLink(null)).toBeNull();
  });
});
