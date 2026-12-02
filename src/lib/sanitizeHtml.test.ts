import { describe, expect, it } from "vitest";
import { sanitizeRichHtml } from "./sanitizeHtml";

describe("sanitizeRichHtml", () => {
  it("removes event handlers and scripts", () => {
    const out = sanitizeRichHtml('<p onclick="x()">hi</p><script>alert(1)</script><img src="https://a.test/x.png" onerror="alert(1)">');
    expect(out).not.toMatch(/onclick|onerror|<script/i);
    expect(out).toContain("hi");
  });
  it("drops javascript: and data: links, even with embedded whitespace", () => {
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">x</a>')).not.toMatch(/javascript/i);
    expect(sanitizeRichHtml('<a href="java\tscript:alert(1)">x</a>')).not.toMatch(/script:/i);
    expect(sanitizeRichHtml('<a href="data:text/html;base64,AAAA">x</a>')).not.toMatch(/data:/i);
    expect(sanitizeRichHtml('<img src="javascript:alert(1)">')).not.toMatch(/javascript/i);
  });
  it("keeps safe links and hardens them", () => {
    const out = sanitizeRichHtml('<a href="https://example.org/a">go</a>');
    expect(out).toContain('href="https://example.org/a"');
    expect(out).toContain("noopener");
  });
  it("drops iframes, svg and forms", () => {
    const out = sanitizeRichHtml('<iframe src="https://evil.test"></iframe><svg onload="x()"></svg><form action="https://evil.test"><input></form><b>ok</b>');
    expect(out).toBe("<b>ok</b>");
  });
  it("strips style and class attributes", () => {
    expect(sanitizeRichHtml('<p style="position:fixed" class="x">t</p>')).toBe("<p>t</p>");
  });
});
