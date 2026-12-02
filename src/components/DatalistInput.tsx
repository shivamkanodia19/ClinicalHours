import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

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
}: DatalistInputProps) {
  const listId = `${id}-list`;

  return (
    <>
      <Input
        id={id}
        type="text"
        list={listId}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
      />
      <datalist id={listId}>
        {options.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      {showCustomHint && allowCustom && <CustomValueHint value={value} options={options} />}
    </>
  );
}

