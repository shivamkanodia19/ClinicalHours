import * as React from "react";
import { Input } from "@/components/ui/input";
import { suggestOptions } from "@/lib/data/suggest";

/** True when the typed text is non-empty and matches no suggestion, so free text is being used. */
export function isCustomValue(value: string, options: string[]): boolean {
  const v = value.trim().toLowerCase();
  return v !== "" && !options.some((o) => o.toLowerCase() === v);
}

/** Tells the student their own wording is accepted when nothing in the list matches. */
export function CustomValueHint({ value, options }: { value: string; options: string[] }) {
  if (!isCustomValue(value, options)) return null;
  return (
    <p className="text-meta text-muted-foreground">
      Not in our list? That&apos;s fine, we&apos;ll save it as typed.
    </p>
  );
}

interface DatalistInputProps {
  value: string;
  onValueChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id: string;
  allowCustom?: boolean;
  /** Show a "Use "<text>"" hint when the typed text matches no option. */
  showCustomHint?: boolean;
  /** Called once per typed value (after a short pause) that matches nothing and has no suggestions. */
  onNoMatch?: (value: string) => void;
  /** The student's state (name or code); suggestions in that state rank first. */
  homeState?: string | null;
}

export function DatalistInput({
  value,
  onValueChange,
  options,
  placeholder = "Type or select...",
  disabled = false,
  className,
  id,
  allowCustom = true,
  showCustomHint = false,
  onNoMatch,
  homeState,
}: DatalistInputProps) {
  const [focused, setFocused] = React.useState(false);
  const suggestions = React.useMemo(() => (focused ? suggestOptions(value, options, 6, homeState) : []), [focused, value, options, homeState]);
  const noMatch = suggestions.length === 0 && isCustomValue(value, options);
  const noMatchRef = React.useRef(onNoMatch);
  noMatchRef.current = onNoMatch;
  React.useEffect(() => {
    if (!focused || !noMatch || !noMatchRef.current) return;
    const v = value.trim();
    const t = setTimeout(() => noMatchRef.current?.(v), 1200);
    return () => clearTimeout(t);
  }, [focused, noMatch, value]);

  return (
    <>
      <Input
        id={id}
        type="text"
        autoComplete="off"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
      />
      {suggestions.length > 0 && (
        <ul aria-label="Suggestions" className="flex flex-wrap gap-1.5 pt-0.5">
          {suggestions.map((o) => (
            <li key={o}>
              <button
                type="button"
                // mousedown fires before the input's blur, so the pick lands before the list closes
                onMouseDown={(e) => {
                  e.preventDefault();
                  onValueChange(o);
                }}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-meta text-foreground hover:bg-accent"
              >
                {o}
              </button>
            </li>
          ))}
        </ul>
      )}
      {showCustomHint && allowCustom && noMatch && <CustomValueHint value={value} options={options} />}
    </>
  );
}

