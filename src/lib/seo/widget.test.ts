import { describe, expect, it } from "vitest";
import { widgetSnippet } from "./widget";

describe("widgetSnippet", () => {
  it("links the city hub outside the iframe when the city has a hub page", () => {
    const s = widgetSnippet({ stateSlug: "texas", stateName: "Texas", abbr: "TX", city: { slug: "austin", name: "Austin", count: 120 } });
    expect(s).toContain('src="https://www.clinicalhours.org/embed?state=texas&city=austin"');
    expect(s).toContain('<p><a href="https://www.clinicalhours.org/clinical-volunteering/texas/austin">Clinical volunteering in Austin, TX</a>');
  });
  it("falls back to the state page for small cities and escapes names", () => {
    const s = widgetSnippet({ stateSlug: "texas", stateName: "Texas", abbr: "TX", city: { slug: "x", name: 'A"<b>', count: 2 } });
    expect(s).toContain('href="https://www.clinicalhours.org/clinical-volunteering/texas"');
    expect(s).toContain("A&quot;&lt;b&gt;, TX");
    expect(s).not.toContain("<b>");
  });
});
