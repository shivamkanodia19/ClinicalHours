import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HEARD_OPTIONS, heardOption, type HeardKey, type HeardValue } from "@/lib/heardAbout";

interface Props {
  id: string;
  value: HeardValue;
  onChange: (v: HeardValue) => void;
  /** Called when the detail box loses focus (so callers can save then). */
  onDetailBlur?: (v: HeardValue) => void;
}

/** "How did you hear about us?": a select, plus a short box for Other and an optional "Which one?" for AI and social. */
export function HeardAboutField({ id, value, onChange, onDetailBlur }: Props) {
  const opt = value.key ? heardOption(value.key) : undefined;
  const detail = opt?.detail;
  return (
    <div className="space-y-2">
      <Select value={value.key || undefined} onValueChange={(k) => onChange({ key: k as HeardKey, detail: "" })}>
        <SelectTrigger id={id} className="h-9 max-w-md">
          <SelectValue placeholder="Choose one" />
        </SelectTrigger>
        <SelectContent>
          {HEARD_OPTIONS.map((o) => (
            <SelectItem key={o.key} value={o.key}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {detail && (
        <Input
          aria-label={detail.kind === "text" ? "Tell us where" : "Which one? (optional)"}
          className="h-9 max-w-md"
          maxLength={detail.max}
          value={value.detail}
          placeholder={detail.kind === "text" ? "Tell us where" : "Which one? (optional)"}
          onChange={(e) => onChange({ ...value, detail: e.target.value })}
          onBlur={() => onDetailBlur?.(value)}
        />
      )}
    </div>
  );
}
