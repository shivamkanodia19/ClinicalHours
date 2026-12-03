import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { usePath } from "@/components/profile/usePath";
import { applicationSystem } from "@/lib/path";
import {
  AMCAS_LIMIT,
  AMCAS_MEANINGFUL_LIMIT,
  MAX_BODY,
  MAX_LABEL,
  MAX_MEANINGFUL,
  MAX_TITLE,
  bodyLimit,
  overLimitBy,
  PRESET_TAGS,
} from "@/lib/journal/types";
import type { JournalInput, SiteOption } from "./useJournal";

interface EntryFormProps {
  value: JournalInput;
  onChange: (patch: Partial<JournalInput>) => void;
  sites: SiteOption[];
  /** Most Meaningful entries other than this one. */
  meaningfulOthers: number;
  /** Buttons rendered at the end of the footer row. */
  actions?: ReactNode;
  /** Shown above the textarea (e.g. the prompt strip). */
  aboveBody?: ReactNode;
  onSubmitShortcut?: () => void;
  autoFocusBody?: boolean;
  /** New-entry layout: one box that opens on focus; title, hours, tags, prompts and Most Meaningful sit behind "More". */
  compact?: boolean;
  /** Changing this number moves focus into the text box (e.g. after "Start from a shift you logged"). */
  focusSignal?: number;
}

function Counter({ n, limit, label, active }: { n: number; limit: number; label: string; active: boolean }) {
  const over = n > limit;
  return (
    <span
      className={cn(
        "tabular-nums text-meta",
        over ? "font-medium text-destructive" : active ? "text-foreground" : "text-muted-foreground",
      )}
      aria-label={`${n} of ${limit} characters for ${label}${over ? ", over the limit" : ""}`}
    >
      {n.toLocaleString()} / {limit.toLocaleString()} <span className="text-muted-foreground">{label}</span>
    </span>
  );
}

/** The fields of one journal entry. Used by the composer and by inline edit. */
export function EntryForm({
  value,
  onChange,
  sites,
  meaningfulOthers,
  actions,
  aboveBody,
  onSubmitShortcut,
  autoFocusBody,
  compact = false,
  focusSignal,
}: EntryFormProps) {
  const uid = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  const [more, setMore] = useState(false);
  const expanded = !compact || focused || !!value.body || !!value.title || !!value.experience_label || value.tags.length > 0 || value.hours != null;
  const hideUnlessMore = compact && !more ? "hidden" : "";
  useEffect(() => {
    if (focusSignal) bodyRef.current?.focus();
  }, [focusSignal]);
  const sys = applicationSystem(usePath());
  const mdPath = sys.name === "AMCAS";
  // Most Meaningful is an AMCAS idea (3 entries, 1,325 characters). CASPA, NursingCAS and the rest have no such thing: hide it, except
  // on an entry that is already marked, so the student can turn it off.
  const showMeaningful = mdPath || value.is_most_meaningful;
  const [customTag, setCustomTag] = useState("");
  const chars = value.body.trim().length;
  const over = overLimitBy(value.body, value.is_most_meaningful);
  const limitReached = !value.is_most_meaningful && meaningfulOthers >= MAX_MEANINGFUL;
  const tagOptions = [...PRESET_TAGS, ...value.tags.filter((t) => !(PRESET_TAGS as readonly string[]).includes(t))];

  const toggleTag = (tag: string) =>
    onChange({ tags: value.tags.includes(tag) ? value.tags.filter((t) => t !== tag) : [...value.tags, tag] });

  const setSite = (text: string) => {
    const match = sites.find((s) => s.label.toLowerCase() === text.trim().toLowerCase());
    onChange(
      match
        ? { experience_label: match.label, opportunity_id: match.opportunity_id, tracker_item_id: match.tracker_item_id }
        : { experience_label: text || null, opportunity_id: null, tracker_item_id: null },
    );
  };

  const addCustomTag = () => {
    const t = customTag.trim().slice(0, 40);
    if (t && !value.tags.some((x) => x.toLowerCase() === t.toLowerCase())) onChange({ tags: [...value.tags, t] });
    setCustomTag("");
  };

  return (
    <div className={cn(compact ? "flex flex-col gap-3" : "space-y-3")}>
      <div className={cn("grid grid-cols-2 gap-2 md:grid-cols-[9.5rem_1fr_1fr_5.5rem]", compact && "order-2 md:grid-cols-[9.5rem_1fr]", compact && !expanded && "hidden")}>
        <div>
          <Label htmlFor={`${uid}-date`} className="mb-1 block text-meta text-muted-foreground">
            Date
          </Label>
          <DateInput
            id={`${uid}-date`}
            value={value.entry_date}
            onChange={(e) => e.target.value && onChange({ entry_date: e.target.value })}
            className="h-9"
          />
        </div>
        <div className={cn("col-span-2 md:col-span-1 md:order-none", hideUnlessMore)}>
          <Label htmlFor={`${uid}-title`} className="mb-1 block text-meta text-muted-foreground">
            Title (optional)
          </Label>
          <Input
            id={`${uid}-title`}
            value={value.title}
            maxLength={MAX_TITLE}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="e.g. First night shift"
            className="h-9"
          />
        </div>
        <div className="col-span-2 md:col-span-1">
          <Label htmlFor={`${uid}-site`} className="mb-1 block text-meta text-muted-foreground">
            {compact ? "Place (optional)" : "Site (optional)"}
          </Label>
          <Input
            id={`${uid}-site`}
            value={value.experience_label ?? ""}
            maxLength={MAX_LABEL}
            list={`${uid}-sites`}
            onChange={(e) => setSite(e.target.value)}
            placeholder="Pick a saved site or type one"
            className="h-9"
            autoComplete="off"
          />
          <datalist id={`${uid}-sites`}>
            {sites.map((s) => (
              <option key={s.label} value={s.label} />
            ))}
          </datalist>
        </div>
        <div className={hideUnlessMore}>
          <Label htmlFor={`${uid}-hours`} className="mb-1 block text-meta text-muted-foreground">
            Hours
          </Label>
          <Input
            id={`${uid}-hours`}
            type="number"
            inputMode="decimal"
            min={0}
            max={24}
            step={0.25}
            value={value.hours ?? ""}
            onChange={(e) => {
              const n = e.target.value === "" ? null : Number(e.target.value);
              onChange({ hours: n != null && Number.isFinite(n) && n >= 0 && n <= 24 ? n : null });
            }}
            placeholder="e.g. 4"
            className="h-9"
          />
        </div>
      </div>

      <div className={cn(compact && "order-1")}>
        <Label htmlFor={`${uid}-body`} className="sr-only">
          Journal entry
        </Label>
        {aboveBody && <div className={hideUnlessMore}>{aboveBody}</div>}
        <Textarea
          id={`${uid}-body`}
          ref={bodyRef}
          value={value.body}
          maxLength={MAX_BODY}
          rows={compact && !expanded ? 2 : 4}
          autoFocus={autoFocusBody}
          onFocus={() => setFocused(true)}
          onChange={(e) => onChange({ body: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && onSubmitShortcut) {
              e.preventDefault();
              onSubmitShortcut();
            }
          }}
          placeholder={compact ? "What happened today that you want to remember?" : "What happened? What did you see, do, feel, learn?"}
          aria-invalid={over > 0}
          className={cn(compact && !expanded ? "min-h-[3.5rem] resize-y" : "min-h-[7rem] resize-y", over > 0 && "border-destructive focus-visible:ring-destructive")}
        />
        {over > 0 && (
          <p role="alert" className="mt-1 text-meta font-medium text-destructive">
            {over.toLocaleString()} over the {bodyLimit(value.is_most_meaningful).toLocaleString()}-character limit. Trim it to save
            {value.is_most_meaningful || !mdPath ? "." : `, or turn on Most Meaningful for ${AMCAS_MEANINGFUL_LIMIT.toLocaleString()}.`}
          </p>
        )}
      </div>

      {compact && expanded && (
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((m) => !m)}
          className="order-3 self-start text-meta font-medium text-primary hover:underline"
        >
          {more ? "Fewer options" : `More: title, hours, tags, prompts${mdPath ? ", Most Meaningful" : ""}`}
        </button>
      )}

      <div className={cn("flex flex-wrap items-center gap-1.5", compact && "order-4", hideUnlessMore)} role="group" aria-label="Tags">
        {tagOptions.map((tag) => {
          const on = value.tags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              onClick={() => toggleTag(tag)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-meta transition-colors",
                on
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-surface text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {tag}
            </button>
          );
        })}
        <Input
          value={customTag}
          onChange={(e) => setCustomTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustomTag();
            }
          }}
          onBlur={addCustomTag}
          placeholder="+ tag"
          aria-label="Add a custom tag"
          maxLength={40}
          className="h-7 w-24 px-2 text-meta"
        />
      </div>

      <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2", compact && "order-5", compact && !more && "justify-end", compact && !expanded && "hidden")}>
        <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", hideUnlessMore)}>
          <Counter n={chars} limit={AMCAS_LIMIT} label="description" active={!value.is_most_meaningful} />
          {showMeaningful && <Counter n={chars} limit={AMCAS_MEANINGFUL_LIMIT} label="Most Meaningful" active={value.is_most_meaningful} />}
          {showMeaningful && (
          <div className="flex items-center gap-2">
            <Switch
              id={`${uid}-mm`}
              checked={value.is_most_meaningful}
              disabled={limitReached}
              onCheckedChange={(v) => onChange({ is_most_meaningful: v })}
            />
            <Label htmlFor={`${uid}-mm`} className="text-meta">
              Most Meaningful{" "}
              <span className="text-muted-foreground">
                ({Math.min(meaningfulOthers + (value.is_most_meaningful ? 1 : 0), MAX_MEANINGFUL)} of {MAX_MEANINGFUL})
              </span>
            </Label>
          </div>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <p className={cn("text-meta text-muted-foreground", compact && "order-6", hideUnlessMore)}>
        {mdPath
          ? `AMCAS lets you mark up to ${MAX_MEANINGFUL} entries as Most Meaningful. Those get ${AMCAS_MEANINGFUL_LIMIT.toLocaleString()} characters; other descriptions get ${AMCAS_LIMIT.toLocaleString()}.`
          : `Entries are kept to ${AMCAS_LIMIT.toLocaleString()} characters so they paste into most application forms.${sys.named ? ` Check the current ${sys.name} instructions for its own limits.` : ""}`}
      </p>
    </div>
  );
}
