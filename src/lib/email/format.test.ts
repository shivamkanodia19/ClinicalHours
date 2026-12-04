import { describe, expect, it } from "vitest";
import { inlineHtml, listItems, plainText } from "../../../supabase/functions/_shared/email/format";
import { announcementCustom } from "../../../supabase/functions/_shared/email/templates";
import { renderHtml, renderText } from "../../../supabase/functions/_shared/email/layout";

describe("announcement formatting", () => {
  it("renders bold, italic and links, escaping everything else", () => {
    expect(inlineHtml("**Big** and *small* <b>x</b>")).toBe("<strong>Big</strong> and <em>small</em> &lt;b&gt;x&lt;/b&gt;");
    expect(inlineHtml("[See openings](https://www.clinicalhours.org/x?a=1&b=2)")).toBe(
      '<a href="https://www.clinicalhours.org/x?a=1&amp;b=2">See openings</a>',
    );
    expect(inlineHtml("Visit https://clinicalhours.org.")).toBe('Visit <a href="https://clinicalhours.org/">https://clinicalhours.org</a>.');
  });

  it("never turns non-http links into hrefs", () => {
    expect(inlineHtml("[x](javascript:alert(1))")).not.toContain("href");
    expect(inlineHtml('[x](https://a.com" onclick="y)')).not.toContain("onclick=\"y");
  });

  it("leaves lone asterisks alone", () => {
    expect(inlineHtml("5 * 3 = 15")).toBe("5 * 3 = 15");
  });

  it("detects lists and strips markers for plain text", () => {
    expect(listItems("- one\n- **two**")).toEqual(["one", "**two**"]);
    expect(listItems("- one\nnot a list")).toBeNull();
    expect(plainText("**Hi** [site](https://a.com)")).toBe("Hi site (https://a.com)");
  });

  it("flows through the custom announcement HTML and text", () => {
    const t = announcementCustom("Sam", "News", "Hi **{{first_name}}**,\n\n- [Apply](https://a.com)\n- Two", "https://s.org");
    const html = renderHtml(t.content, { reason: "r" }, t.subject);
    const text = renderText(t.content, { reason: "r" });
    expect(html).toContain("<strong>Sam</strong>");
    expect(html).toMatch(/<td[^>]*><a href="https:\/\/a.com\/"[^>]*>Apply<\/a><\/td>/);
    expect(text).toContain("Hi Sam,");
    expect(text).toContain("- Apply (https://a.com)");
    expect(t.content.preheader).toBe("Hi Sam,");
  });
});
