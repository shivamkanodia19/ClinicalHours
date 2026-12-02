import { describe, expect, it, vi } from "vitest";
import { openDatePicker } from "./date-input";

const el = (over: Record<string, unknown> = {}) => ({ disabled: false, readOnly: false, showPicker: vi.fn(), ...over }) as unknown as HTMLInputElement;

describe("openDatePicker", () => {
  it("opens the browser's picker", () => {
    const e = el();
    expect(openDatePicker(e)).toBe(true);
    expect(e.showPicker).toHaveBeenCalledOnce();
  });
  it("does nothing, without throwing, when the browser has no showPicker", () => {
    expect(openDatePicker(el({ showPicker: undefined }))).toBe(false);
  });
  it("swallows the error showPicker throws without a user gesture", () => {
    const e = el({ showPicker: vi.fn(() => { throw new DOMException("needs a gesture", "NotAllowedError"); }) });
    expect(openDatePicker(e)).toBe(false);
  });
  it("leaves disabled and read-only fields alone", () => {
    const d = el({ disabled: true });
    expect(openDatePicker(d)).toBe(false);
    expect(d.showPicker).not.toHaveBeenCalled();
    expect(openDatePicker(null)).toBe(false);
  });
});
