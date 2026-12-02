import * as React from "react";
import { Input } from "@/components/ui/input";

/**
 * Opens the browser's date picker, if it has one. showPicker() needs a user gesture (a click or tap is one) and
 * throws when it is missing or the field is disabled; typing the date still works in that case.
 */
export function openDatePicker(el: HTMLInputElement | null | undefined): boolean {
  if (!el || el.disabled || el.readOnly) return false;
  try {
    if (typeof el.showPicker === "function") {
      el.showPicker();
      return true;
    }
  } catch {
    /* unsupported here, or no user gesture: fall through to typing */
  }
  return false;
}

/**
 * One native date field: no extra button next to it. A click or tap anywhere on the field (not only on the small
 * calendar icon the browser draws inside it) opens the picker. Keyboard entry of month, day and year still works.
 */
export const DateInput = React.forwardRef<HTMLInputElement, Omit<React.ComponentProps<typeof Input>, "type">>(({ onClick, ...props }, ref) => (
  <Input
    {...props}
    ref={ref}
    type="date"
    onClick={(e) => {
      onClick?.(e);
      if (!e.defaultPrevented) openDatePicker(e.currentTarget);
    }}
  />
));
DateInput.displayName = "DateInput";
