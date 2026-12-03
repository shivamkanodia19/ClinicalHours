/**
 * Tiny DOM test helpers (jsdom + react-dom/client + act). @testing-library/react is not a project dependency, so component tests that need
 * real events (focus, click, typing) use these instead of pulling a second copy of React from a parent node_modules.
 */
import { act } from "react";
import type { ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<{ root: Root; el: HTMLElement }> = [];

export function mount(ui: ReactElement): { container: HTMLElement; unmount: () => void } {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => root.render(ui));
  mounted.push({ root, el });
  return {
    container: el,
    unmount: () => {
      act(() => root.unmount());
      el.remove();
    },
  };
}

export function cleanup(): void {
  while (mounted.length) {
    const { root, el } = mounted.pop()!;
    act(() => root.unmount());
    el.remove();
  }
}

export function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

/** Focus fires focus + focusin like a real tab-in (React listens to focusin). */
export function focus(el: HTMLElement): void {
  act(() => {
    el.focus();
    el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
}

/** Types into a controlled input: sets the value through the native setter so React sees the change. */
export function type(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export const byText = (root: ParentNode, text: string | RegExp, sel = "*"): HTMLElement | null =>
  Array.from(root.querySelectorAll<HTMLElement>(sel)).find((n) => (typeof text === "string" ? n.textContent?.trim() === text : text.test(n.textContent ?? ""))) ?? null;
