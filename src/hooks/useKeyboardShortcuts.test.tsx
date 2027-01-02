// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppKeyboardShortcuts } from "./useKeyboardShortcuts";

const onSkip = vi.fn();

function Harness() {
  useAppKeyboardShortcuts();
  return (
    <button type="button" aria-label="Close and skip setup" onClick={onSkip}>
      x
    </button>
  );
}

/** Returns false when a handler called preventDefault. */
const press = (init: KeyboardEventInit) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

describe("app keyboard shortcuts", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(<Harness />));
    onSkip.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("does not skip setup when Escape is pressed", () => {
    press({ key: "Escape" });
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("leaves the browser's print, bookmark, history and open keys alone", () => {
    for (const key of ["p", "d", "h", "o"]) {
      expect(press({ key, ctrlKey: true })).toBe(true);
    }
  });
});
