import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface EditableCellProps {
  value: string;
  onCommit: (value: string) => void | Promise<unknown>;
  label: string;
  type?: "text" | "date" | "email" | "number";
  placeholder?: string;
  className?: string;
  /** Grid position for Enter-to-move-down. */
  rowIndex?: number;
  column?: string;
  maxLength?: number;
  align?: "left" | "right";
}

/**
 * Borderless input that looks like a cell. Saves on blur or Enter (dates too: browsers fire a change per
 * typed year digit, so committing on change would send several partial dates), Escape reverts. Enter moves focus to the same column in the next row; Tab uses the
 * browser's natural order.
 */
export function EditableCell({
  value,
  onCommit,
  label,
  type = "text",
  placeholder,
  className,
  rowIndex,
  column,
  maxLength,
  align = "left",
}: EditableCellProps) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  const [hasFocus, setHasFocus] = useState(false);
  // Set by Enter/Escape so the blur that follows doesn't commit a second time (or commit a reverted edit).
  const skipBlur = useRef(false);

  // A save that failed keeps what the student typed ("Not saved. Retry") instead of snapping back to the old value.
  const [failed, setFailed] = useState(false);
  const failedRef = useRef(false);
  const markFailed = (on: boolean) => {
    failedRef.current = on;
    setFailed(on);
  };

  useEffect(() => {
    if (!focused.current && !failedRef.current) setDraft(value);
  }, [value]);

  const commit = (next: string) => {
    if (next.trim() === value.trim()) {
      markFailed(false);
      setDraft(value);
      return;
    }
    void Promise.resolve(onCommit(next)).then(
      (ok) => markFailed(ok === false),
      () => markFailed(true),
    );
  };

  const showAddDate = type === "date" && !draft && !hasFocus;
  const input = (
    <input
      type={type}
      value={draft}
      aria-label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      step={type === "number" ? "0.25" : undefined}
      min={type === "number" ? 0 : undefined}
      data-trow={rowIndex}
      data-tcell={column}
      onFocus={() => {
        focused.current = true;
        setHasFocus(true);
        skipBlur.current = false;
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        if (failedRef.current) markFailed(false);
        // A complete, valid date (picker choice or the last typed digit) saves right away so closing the tab
        // before blur can't lose it. Partial years like 0202 fail the range check in toDbPatch and wait for blur.
        if (type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && Number(e.target.value.slice(0, 4)) >= 1990) {
          commit(e.target.value);
        }
      }}
      onBlur={() => {
        focused.current = false;
        setHasFocus(false);
        if (skipBlur.current) {
          skipBlur.current = false;
          return;
        }
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit(draft);
          skipBlur.current = true;
          const next =
            rowIndex !== undefined && column
              ? document.querySelector<HTMLElement>(`[data-trow="${rowIndex + 1}"][data-tcell="${column}"]`)
              : null;
          if (next) next.focus();
          else e.currentTarget.blur();
        } else if (e.key === "Escape") {
          skipBlur.current = true;
          markFailed(false);
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className={cn(
        "h-8 w-full rounded-sm border border-transparent bg-transparent px-2 text-ui text-foreground placeholder:text-muted-foreground/70",
        "hover:border-border focus:border-primary focus:bg-background focus:outline-none focus:ring-1 focus:ring-primary",
        failed && "border-destructive",
        align === "right" && "text-right tabular-nums",
        type === "date" && "tabular-nums",
        showAddDate && "[&::-webkit-datetime-edit]:opacity-0",
        className,
      )}
    />
  );
  const retry = failed ? (
    <span role="alert" className="block px-2 text-meta text-destructive">
      Not saved.{" "}
      <button type="button" className="font-medium underline" onClick={() => commit(draft)}>
        Retry
      </button>
    </span>
  ) : null;
  if (type !== "date")
    return retry ? (
      <div>
        {input}
        {retry}
      </div>
    ) : (
      input
    );
  return (
    <div className="relative">
      {input}
      {showAddDate && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-ui text-muted-foreground/70">
          Add date
        </span>
      )}
      {retry}
    </div>
  );
}
