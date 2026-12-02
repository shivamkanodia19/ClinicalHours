import { describe, expect, it } from "vitest";
import { csvField, csvQuote, neutralizeFormula } from "./csvSafe";

describe("csvSafe", () => {
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", "\tcmd", "\rcmd"])("neutralizes %j", (v) => {
    expect(neutralizeFormula(v)).toBe(`'${v}`);
  });
  it("leaves normal text alone", () => {
    expect(neutralizeFormula("Mercy Hospital")).toBe("Mercy Hospital");
    expect(neutralizeFormula(null)).toBe("");
    expect(neutralizeFormula(42)).toBe("42");
  });
  it("quotes and escapes", () => {
    expect(csvQuote('say "hi"')).toBe('"say ""hi"""');
    expect(csvQuote('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvField("a,b")).toBe('"a,b"');
    expect(csvField("plain")).toBe("plain");
    expect(csvField("=2+2")).toBe("'=2+2");
  });
});
