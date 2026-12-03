import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeOrgName } from "@/lib/hoursMatching";

/** Suggestions to show for what is typed: everything when empty (on focus), else names containing the typed words. */
export function filterPlaceSuggestions(names: string[], typed: string, limit = 8): string[] {
  const q = normalizeOrgName(typed);
  const hits = q ? names.filter((n) => normalizeOrgName(n).includes(q) && normalizeOrgName(n) !== q) : names;
  return hits.slice(0, limit);
}

/**
 * Place field with a visible list of saved places, own clinics and recent places. It opens on focus and narrows as you type.
 * It replaces a native <datalist>, which many browsers (and phones) do not show on focus and which no test can see.
 */
export function PlaceInput({
  id,
  value,
  onChange,
  suggestions,
  placeholder,
  label,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  suggestions: string[];
  placeholder?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => (open ? filterPlaceSuggestions(suggestions, value) : []), [open, suggestions, value]);
  const listId = `${id}-options`;
  return (
    <>
      <Input
        id={id}
        className="mt-1.5"
        value={value}
        maxLength={200}
        autoComplete="off"
        role="combobox"
        aria-expanded={shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setOpen(true);
          onChange(e.target.value);
        }}
      />
      <ul id={listId} role="listbox" aria-label={label ?? "Suggested places"} hidden={shown.length === 0} className="mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-surface shadow-sm">
        {shown.map((n) => (
          <li key={n} role="option" aria-selected={normalizeOrgName(n) === normalizeOrgName(value)}>
            <button
              type="button"
              tabIndex={-1}
              // mousedown lands before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(n);
                setOpen(false);
              }}
              className="block w-full truncate px-3 py-2 text-left text-ui text-foreground hover:bg-accent"
            >
              {n}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
