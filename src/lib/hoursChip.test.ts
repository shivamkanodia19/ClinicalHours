import { describe, expect, it } from "vitest";
import { hoursChip } from "@/components/opportunities/opportunityUtils";

describe("hoursChip (round 7: bare 'Varies' on cards read as a status)", () => {
  it("turns a bare Varies into the one no-answer phrase", () => {
    expect(hoursChip("Varies")).toBe("Not confirmed yet");
    expect(hoursChip(" varies. ")).toBe("Not confirmed yet");
  });
  it("keeps real values and hides junk", () => {
    expect(hoursChip("4-8 hours/week")).toBe("4-8 hours/week");
    expect(hoursChip("Varies by role")).toBe("Varies by role");
    expect(hoursChip("")).toBeNull();
    expect(hoursChip("12.123456")).toBeNull();
  });
});
