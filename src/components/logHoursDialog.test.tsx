// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, click, mount } from "@/test-utils/dom";
import { LogHoursDialog } from "./LogHoursDialog";

afterEach(cleanup);

const btn = (label: string) => Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === label) ?? null;

describe("LogHoursDialog two-tab conflict (Owen)", () => {
  it("the Reload / Save anyway buttons are inside the dialog, so the scrim cannot cover them", () => {
    const onReload = vi.fn();
    const onSaveAnyway = vi.fn();
    mount(<LogHoursDialog open onOpenChange={() => {}} onSubmit={() => true} conflict={{ onReload, onSaveAnyway }} editingId="e1" initial={{ organization: "A", hours: 2 }} />);
    const dialog = document.querySelector('[role="dialog"]')!;
    const alert = dialog.querySelector('[data-testid="edit-conflict"]');
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toContain("This session changed in another tab.");
    click(btn("Reload")!);
    click(btn("Save anyway")!);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onSaveAnyway).toHaveBeenCalledTimes(1);
    expect(dialog.contains(btn("Reload"))).toBe(true);
  });

  it("no conflict, no alert", () => {
    mount(<LogHoursDialog open onOpenChange={() => {}} onSubmit={() => true} />);
    expect(document.querySelector('[data-testid="edit-conflict"]')).toBeNull();
  });
});
